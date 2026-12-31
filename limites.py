"""Limite de tentativas em memória (o backend roda em um só processo)."""
import threading
import time


class Limitador:
    def __init__(self, maximo, janela_segundos):
        self.maximo = maximo
        self.janela = janela_segundos
        self._registros = {}
        self._trava = threading.Lock()

    def _recentes(self, chave):
        corte = time.monotonic() - self.janela
        return [t for t in self._registros.get(chave, ()) if t > corte]

    def bloqueado(self, chave):
        with self._trava:
            return len(self._recentes(chave)) >= self.maximo

    def registrar(self, chave):
        with self._trava:
            if len(self._registros) > 5000:
                self._registros = {c: r for c in list(self._registros) if (r := self._recentes(c))}
            self._registros[chave] = self._recentes(chave) + [time.monotonic()]

    def esquecer(self, chave):
        with self._trava:
            self._registros.pop(chave, None)
