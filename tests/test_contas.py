import pytest
from sqlalchemy.exc import IntegrityError

import banco
import contas
import email_api
import sincronizacao
import valorant_api
import whatsapp
from conftest import partida_bruta

CADASTRO = {"nick": "nova", "tag": "BR1", "email": "nova@x.com", "password": "senha-boa-1"}
ENTRAR = {"email": "nova@x.com", "password": "senha-boa-1"}


@pytest.fixture(autouse=True)
def sem_rede(monkeypatch):
    monkeypatch.setattr(valorant_api, 'conta', lambda n, t: {"puuid": f"p-{n}", "name": n, "tag": t})
    monkeypatch.setattr(contas, 'avisar_admin', lambda pedido: None)


@pytest.fixture
def admin(jogador, autorizado, db):
    chefe = jogador('chefe')
    db("UPDATE player SET admin = TRUE WHERE id_player = :id", id=chefe)
    return autorizado(chefe)


def id_da_nova(db):
    return db("SELECT id_player FROM player WHERE nick = 'nova'")[0]['id_player']


def mudar(cliente, admin, id_player, acao):
    return cliente.post(f'/api/admin/contas/{id_player}', json={"acao": acao}, headers=admin)


def test_conta_antiga_continua_liberada(cliente, db):
    db("INSERT INTO player (nick, player_tag, email, password) VALUES ('velha', 'BR1', 'v@x.com', 'x')")
    with banco.conectar():
        pass
    assert db("SELECT situacao, admin FROM player") == [{"situacao": 'aprovada', "admin": False}]
    # Um cadastro que não diga a situação nasce sem acesso
    db("INSERT INTO player (nick, player_tag, email, password) VALUES ('outra', 'BR1', 'o@x.com', 'x')")
    assert db("SELECT situacao FROM player WHERE nick = 'outra'")[0]['situacao'] == 'pendente'


def test_conta_nova_so_entra_depois_de_aprovada(cliente, admin, db):
    r = cliente.post('/register', json=CADASTRO)
    assert r.status_code == 201 and 'aprovar' in r.json['msg']
    r = cliente.post('/login', json=ENTRAR)
    assert r.status_code == 403 and 'aprovação' in r.json['msg'] and 'access_token' not in r.json
    # Com a senha errada, não dá para saber que a conta existe
    assert cliente.post('/login', json={**ENTRAR, "password": "errada"}).status_code == 401

    assert cliente.get('/api/conta', headers=admin).json == {"admin": True, "pendentes": 1}
    assert mudar(cliente, admin, id_da_nova(db), 'aprovar').status_code == 200
    r = cliente.post('/login', json=ENTRAR)
    assert r.status_code == 200
    nova = {"Authorization": f"Bearer {r.json['access_token']}"}
    assert cliente.get('/api/conta', headers=nova).json == {"admin": False, "pendentes": 0}


def test_recusar_libera_nick_e_email(cliente, admin, db):
    cliente.post('/register', json=CADASTRO)
    assert mudar(cliente, admin, id_da_nova(db), 'recusar').status_code == 200
    assert cliente.post('/login', json=ENTRAR).status_code == 401
    assert cliente.post('/register', json=CADASTRO).status_code == 201


def test_bloquear_derruba_o_login_ja_feito(cliente, admin, jogador, autorizado):
    ana = jogador('ana')
    token = autorizado(ana)
    assert cliente.get('/api/jogadores', headers=token).status_code == 200
    assert mudar(cliente, admin, ana, 'bloquear').status_code == 200
    assert cliente.get('/api/jogadores', headers=token).status_code == 401
    assert mudar(cliente, admin, ana, 'liberar').status_code == 200
    assert cliente.get('/api/jogadores', headers=token).status_code == 200


def test_token_de_conta_pendente_nao_abre_nada(cliente, admin, autorizado, db):
    cliente.post('/register', json=CADASTRO)
    for rota in ('/api/matches', '/api/conta', '/api/admin/contas'):
        assert cliente.get(rota, headers=autorizado(id_da_nova(db))).status_code == 401, rota


def test_so_o_admin_abre_a_tela(cliente, admin, jogador, autorizado, db):
    ana, bia = jogador('ana'), jogador('bia')
    comum = autorizado(ana)
    assert cliente.get('/api/admin/contas').status_code == 401
    assert cliente.get('/api/admin/contas', headers=comum).status_code == 403
    assert mudar(cliente, comum, bia, 'bloquear').status_code == 403
    assert db("SELECT situacao FROM player WHERE nick = 'bia'")[0]['situacao'] == 'aprovada'
    lista = cliente.get('/api/admin/contas', headers=admin).json
    assert len(lista) == 3 and all('password' not in c for c in lista)
    with pytest.raises(IntegrityError):
        db("UPDATE player SET admin = TRUE WHERE id_player = :id", id=ana)


def test_acoes_que_nao_valem(cliente, admin, jogador, db):
    ana = jogador('ana')
    chefe = db("SELECT id_player FROM player WHERE admin")[0]['id_player']
    # Recusar apaga a conta, então só pode valer para um pedido pendente
    for alvo, acao in ((ana, 'recusar'), (ana, 'aprovar'), (ana, 'x'), (chefe, 'bloquear'), (chefe, 'recusar'), (999, 'aprovar')):
        assert mudar(cliente, admin, alvo, acao).status_code == 400, acao
    assert len(db("SELECT 1 FROM player WHERE situacao = 'aprovada'")) == 2


def test_pendente_fica_fora_do_grupo(cliente, admin, db):
    cliente.post('/register', json=CADASTRO)
    nova = id_da_nova(db)
    assert [j['nick'] for j in cliente.get('/api/jogadores', headers=admin).json['jogadores']] == ['chefe']
    sincronizacao.salvar_partidas([partida_bruta(red=('nova',))], sincronizacao.carregar_cadastrados())
    assert db("SELECT * FROM stats") == []
    db("UPDATE player SET last_updated = NOW() WHERE admin")
    assert sincronizacao.contar_desatualizados() == 0
    assert sincronizacao.reservar_proximo_jogador(nova) is None
    mudar(cliente, admin, nova, 'aprovar')
    assert sincronizacao.reservar_proximo_jogador()['id_player'] == nova


def test_aviso_ao_admin(cliente, admin, db, monkeypatch):
    monkeypatch.undo()
    zaps, emails = [], []
    monkeypatch.setattr(whatsapp, 'enviar_uma_vez', lambda chave, destino, msg: zaps.append((destino, msg)))
    monkeypatch.setattr(email_api, 'configurado', lambda: True)
    monkeypatch.setattr(email_api, 'enviar', lambda *a: emails.append(a))
    pedido = {"id_player": 9, "nick": "nova", "tag": "BR1"}
    monkeypatch.setenv('WHATSAPP_ADMIN_ID', '55')
    contas.avisar_admin(pedido)
    assert zaps[0][0] == '55' and 'nova#BR1' in zaps[0][1] and not emails

    def falha(*a):
        raise whatsapp.NaoEnviada('x')
    monkeypatch.setattr(whatsapp, 'enviar_uma_vez', falha)
    contas.avisar_admin(pedido)
    assert emails[0][0] == 'chefe@x.com'
