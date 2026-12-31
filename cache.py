"""Cache em memória, esvaziado sempre que entram partidas novas."""
import time

_dados = {}
_geracao = 0
MAXIMO = 200


def limpar():
    global _geracao
    _geracao += 1
    _dados.clear()


def lembrar(chave, segundos, calcular):
    guardado = _dados.get(chave)
    if guardado and guardado[0] > time.monotonic():
        return guardado[1]
    geracao = _geracao
    valor = calcular()
    # Se entraram partidas durante o cálculo, o resultado já nasceu velho
    if geracao == _geracao:
        if len(_dados) >= MAXIMO:
            _dados.clear()
        _dados[chave] = (time.monotonic() + segundos, valor)
    return valor
