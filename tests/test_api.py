import pytest
from sqlalchemy.exc import OperationalError

import banco
import contas
import email_api
import jogadores
import valorant_api
from conftest import partida_bruta

CADASTRO = {"nick": "ana", "tag": "#br1", "email": "Ana@x.com", "password": "senha-boa-1"}


@pytest.fixture(autouse=True)
def conta(monkeypatch):
    monkeypatch.setattr(valorant_api, 'conta', lambda n, t: {"puuid": f"p-{n.lower()}", "name": n.title(), "tag": t.upper()})
    monkeypatch.setattr(contas, 'avisar_admin', lambda pedido: None)


def aprovar_todas(db):
    db("UPDATE player SET situacao = 'aprovada'")


def test_cadastro_e_login(cliente, db):
    assert cliente.post('/register', json=CADASTRO).status_code == 201
    p = db("SELECT nick, player_tag, puuid FROM player")[0]
    assert p == {"nick": 'Ana', "player_tag": 'BR1', "puuid": 'p-ana'}
    aprovar_todas(db)
    r = cliente.post('/login', json={"email": "ana@X.com", "password": "senha-boa-1"})
    assert r.status_code == 200
    token = {"Authorization": f"Bearer {r.json['access_token']}"}
    assert cliente.get('/api/matches', headers=token).json['profile']['nick'] == 'Ana'


@pytest.mark.parametrize('mudanca, trecho', [
    ({"password": "curta"}, '8 caracteres'), ({"password": "x" * 80}, 'longa'),
    ({"email": "sem-arroba"}, 'e-mail'), ({"nick": ""}, 'Preencha'), ({"nick": 5}, 'Preencha')
])
def test_cadastro_recusado(cliente, mudanca, trecho):
    r = cliente.post('/register', json={**CADASTRO, **mudanca})
    assert r.status_code == 400 and trecho in r.json['msg']


def test_cadastro_repetido_ou_inexistente(cliente, monkeypatch):
    cliente.post('/register', json=CADASTRO)
    assert 'e-mail' in cliente.post('/register', json={**CADASTRO, "nick": "outra"}).json['msg']
    assert 'já está cadastrado' in cliente.post('/register', json={**CADASTRO, "email": "b@x.com"}).json['msg']
    monkeypatch.setattr(valorant_api, 'conta', lambda n, t: None)
    assert 'Não encontramos' in cliente.post('/register', json={**CADASTRO, "nick": "zzz", "email": "c@x.com"}).json['msg']


def test_cadastro_segue_se_a_api_estiver_fora(cliente, monkeypatch):
    def fora(n, t):
        raise valorant_api.ApiIndisponivel('x')
    monkeypatch.setattr(valorant_api, 'conta', fora)
    assert cliente.post('/register', json=CADASTRO).status_code == 201


def test_login_bloqueia_depois_de_muitos_erros(cliente):
    cliente.post('/register', json=CADASTRO)
    for _ in range(8):
        assert cliente.post('/login', json={"email": "ana@x.com", "password": "errada"}).status_code == 401
    assert cliente.post('/login', json={"email": "ana@x.com", "password": "senha-boa-1"}).status_code == 429


def test_banco_fora_nao_vira_senha_incorreta(cliente, monkeypatch):
    def fora():
        raise OperationalError('x', {}, Exception('quota'))
    monkeypatch.setattr(jogadores, 'conectar', fora)
    r = cliente.post('/login', json={"email": "ana@x.com", "password": "senha-boa-1"})
    assert r.status_code == 503 and 'fora do ar' in r.json['msg']


def test_recuperar_senha(cliente, db, monkeypatch):
    assert cliente.post('/senha/esqueci', json={"email": "ana@x.com"}).status_code == 503
    enviados = []
    monkeypatch.setattr(email_api, 'configurado', lambda: True)
    monkeypatch.setattr(email_api, 'enviar', lambda *a: enviados.append(a))
    cliente.post('/register', json=CADASTRO)
    aprovar_todas(db)
    # A resposta é a mesma, exista ou não a conta
    a = cliente.post('/senha/esqueci', json={"email": "nada@x.com"})
    b = cliente.post('/senha/esqueci', json={"email": "ana@x.com"})
    assert a.json == b.json and len(enviados) == 1
    codigo = enviados[0][2].split('é ')[1][:6]
    errado = '000000' if codigo != '000000' else '111111'
    corpo = {"email": "ana@x.com", "password": "outra-senha-2"}
    assert cliente.post('/senha/redefinir', json={**corpo, "codigo": errado}).status_code == 400
    assert db("SELECT tentativas FROM codigo_senha")[0]['tentativas'] == 1
    assert cliente.post('/senha/redefinir', json={**corpo, "codigo": codigo}).status_code == 200
    assert cliente.post('/senha/redefinir', json={**corpo, "codigo": codigo}).status_code == 400
    assert cliente.post('/login', json={"email": "ana@x.com", "password": "outra-senha-2"}).status_code == 200


def test_trocar_senha_logado(cliente, autorizado, db):
    cliente.post('/register', json=CADASTRO)
    aprovar_todas(db)
    h = autorizado(db("SELECT id_player FROM player")[0]['id_player'])
    assert cliente.post('/api/conta/senha', json={"atual": "nao", "password": "nova-senha-3"}, headers=h).status_code == 400
    assert cliente.post('/api/conta/senha', json={"atual": "senha-boa-1", "password": "nova-senha-3"}, headers=h).status_code == 200


def test_elo_usa_o_ultimo_conhecido_quando_a_api_falha(cliente, jogador, autorizado, monkeypatch):
    ana = jogador('ana', tier=15, rr=40)

    def fora(j):
        raise valorant_api.LimiteAtingido()
    monkeypatch.setattr(valorant_api, 'elo_atual', fora)
    r = cliente.get(f'/api/player/{ana}/rank', headers=autorizado(ana)).json
    assert r['ao_vivo'] is False and r['rank']['tier'] == 15


def test_rotas_respondem_e_exigem_login(cliente, jogador, autorizado, monkeypatch):
    ana, bia = jogador('ana', puuid='p-ana'), jogador('bia', puuid='p-bia')
    h = autorizado(ana)
    import sincronizacao
    sincronizacao.salvar_partidas([partida_bruta(red=('ana', 'bia'))], sincronizacao.carregar_cadastrados())
    for rota in ('/api/matches', f'/api/player/{bia}', '/api/leaderboard?period=month', '/api/duplas?periodo=mes',
                 '/api/hall', f'/api/comparar?a={ana}&b={bia}', f'/api/player/{ana}/elo', '/api/jogadores',
                 f'/api/player/{ana}/desempenho?periodo=trimestre', '/api/partida/m1'):
        assert cliente.get(rota).status_code == 401, rota
        assert cliente.get(rota, headers=h).status_code == 200, rota
    for rota, codigo in (('/api/player/999', 404), ('/api/comparar?a=x&b=1', 400), ('/api/matches?week=abc', 400),
                         ('/api/partida/nada', 404)):
        assert cliente.get(rota, headers=h).status_code == codigo, rota


def test_permissao_do_navegador_fica_guardada(cliente):
    r = cliente.options('/api/matches', headers={"Origin": "https://x", "Access-Control-Request-Method": "GET"})
    assert r.headers['Access-Control-Max-Age'] == '7200'


def test_placar_liga_quem_e_do_site_ao_perfil(cliente, jogador, autorizado):
    import sincronizacao
    ana = jogador('ana', puuid='p-ana')
    sincronizacao.salvar_partidas([partida_bruta()], sincronizacao.carregar_cadastrados())
    jogadores_ = cliente.get('/api/partida/m1', headers=autorizado(ana)).json['jogadores']
    assert {j['nick']: j['id_player'] for j in jogadores_} == {'ana': ana, 'rival': None}
    assert all('puuid' not in j for j in jogadores_)
