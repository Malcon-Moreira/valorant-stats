# Usado só quando o backend roda no Render (gunicorn lê este arquivo sozinho).
# Com threads, um pedido lento não deixa os outros na fila.
worker_class = "gthread"
threads = 4
