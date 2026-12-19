// client/src/components/invocacao/Sigilo.tsx
// O selo do círculo de invocação: dois anéis, marcas de relógio e uma estrela de seis pontas.
// Aparece no topo da página e no verso das cartas, para que a carta "venha" do círculo.
// A cor vem de `currentColor`, então quem chama escolhe com uma classe de texto.
export default function Sigilo({ className = '' }: { className?: string }) {
  const marcas = Array.from({ length: 24 }, (_, i) => i * 15)
  return (
    <svg viewBox="0 0 100 100" fill="none" aria-hidden="true" className={className}>
      <circle cx="50" cy="50" r="46" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="50" cy="50" r="40" stroke="currentColor" strokeWidth="0.6" strokeDasharray="1.5 3" />
      {marcas.map((grau) => (
        <line
          key={grau}
          x1="50"
          y1="4"
          x2="50"
          y2={grau % 45 === 0 ? 10 : 7.5}
          stroke="currentColor"
          strokeWidth="0.8"
          transform={`rotate(${grau} 50 50)`}
        />
      ))}
      <path d="M50 14 L81.2 68 L18.8 68 Z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
      <path d="M50 86 L18.8 32 L81.2 32 Z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
      <circle cx="50" cy="50" r="12" stroke="currentColor" strokeWidth="0.8" />
      <circle cx="50" cy="50" r="2.2" fill="currentColor" />
    </svg>
  )
}
