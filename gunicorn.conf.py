# O gunicorn lê este arquivo sozinho.
# Com threads, um pedido lento não deixa os outros na fila.
worker_class = "gthread"
threads = 4


def post_worker_init(worker):
    from tarefas import iniciar_tarefas
    iniciar_tarefas()
