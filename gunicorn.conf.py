# O gunicorn lê este arquivo sozinho.
# Com threads, um pedido lento não deixa os outros na fila.
worker_class = "gthread"
threads = 4


def post_worker_init(worker):
    from tarefas import iniciar_tarefas
    iniciar_tarefas()


def worker_exit(server, worker):
    # O Render avisa antes de dormir; é a hora de somar o tempo que o backend ficou ligado
    try:
        from manutencao import relogio
        relogio.gravar()
    except Exception as e:
        print(f"[Uso] Tempo ligado não gravado: {type(e).__name__}")
