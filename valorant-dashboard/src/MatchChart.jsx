import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer
} from 'recharts';

function AgentTick({ x, y, payload, data, agents }) {
  const entry = data[payload?.index];
  const agentKey = String(entry?.agent || '').toLowerCase().trim();
  const iconUrl = agents?.[agentKey]?.icon;

  if (!iconUrl) {
    return (
      <text x={x} y={y + 14} textAnchor="middle" fill="#a0aec0" fontSize={11}>
        {payload?.value}
      </text>
    );
  }

  return (
    <g transform={`translate(${x},${y + 6})`}>
      <image href={iconUrl} x={-12} y={0} width={24} height={24} />
      <text x={0} y={36} textAnchor="middle" fill="#a0aec0" fontSize={10}>
        {payload?.value}
      </text>
    </g>
  );
}

export default function MatchChart({ data, agents }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 24 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#2d3748" vertical={false} />
        <XAxis
          dataKey="name"
          stroke="#a0aec0"
          tick={(props) => <AgentTick {...props} data={data} agents={agents} />}
          height={54}
          tickLine={false}
          axisLine={false}
        />
        <YAxis stroke="#a0aec0" fontSize={12} tickLine={false} axisLine={false} />
        <Tooltip contentStyle={{ backgroundColor: '#1a202c', borderColor: '#2d3748', borderRadius: '8px', color: '#fff' }} />
        <Legend />
        <Bar dataKey="Kills" fill="#ff4655" radius={[4, 4, 0, 0]} maxBarSize={50} />
        <Bar dataKey="Deaths" fill="#4a5568" radius={[4, 4, 0, 0]} maxBarSize={50} />
      </BarChart>
    </ResponsiveContainer>
  );
}
