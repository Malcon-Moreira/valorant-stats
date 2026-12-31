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
      <div role="alert" className="bg-[#1f2326] rounded-xl p-8 border border-red-500/40 text-center space-y-4">
        {/* Também acontece com quem estava com o site aberto durante uma atualização */}
        <p>Esta tela não abriu. O site pode ter sido atualizado; recarregue a página.</p>
        <button type="button" onClick={() => window.location.reload()} className="bg-[#ff4655] hover:bg-[#e03e4b] text-white font-semibold px-4 py-2 rounded-lg">
          Recarregar
        </button>
      </div>
    );
  }
}
