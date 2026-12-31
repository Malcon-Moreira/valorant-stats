import { Swords } from 'lucide-react';

export const Marca = ({ className = '' }) => (
  <span className={`inline-flex items-center gap-2.5 text-xl font-bold tracking-tight ${className}`}>
    <span className="bg-marca-forte text-white p-1.5 rounded-lg"><Swords className="w-5 h-5" /></span>
    <span>Valo<span className="text-marca">Stats</span></span>
  </span>
);
