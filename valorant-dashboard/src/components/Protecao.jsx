import { Component } from 'react';

/** Se uma tela quebrar, mostra um aviso no lugar dela em vez de deixar o site em branco. */
export default class Protecao extends Component {
  state = { quebrou: false };

  static getDerivedStateFromError() {
    return { quebrou: true };
  }

  componentDidCatch(erro) {
    console.error('Erro na tela:', erro);
  }

  render() {
    if (!this.state.quebrou) return this.props.children;
    return (
      <div role="alert" className="painel px-6 py-12 text-center space-y-5">
        {/* Também acontece com quem estava com o site aberto durante uma atualização */}
        <p>Esta tela não abriu. O site pode ter sido atualizado; recarregue a página.</p>
        <button type="button" onClick={() => window.location.reload()} className="botao">
          Recarregar
        </button>
      </div>
    );
  }
}
