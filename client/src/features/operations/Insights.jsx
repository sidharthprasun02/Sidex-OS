import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { Card } from "../../components/ui";
export default function Insights({ metrics, charts }) {
  if (!metrics) return null;
  return (
    <div className="insights">
      <dl className="stats">
        {Object.entries(metrics).map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="plots">
        {charts.map(({ title, unit, points }) => (
          <Card key={title}>
            <h2>{title}</h2>
            {points.length ? (
              <>
                <ResponsiveContainer width="100%" height={185}>
                  <BarChart data={points} margin={{ top: 18, right: 6, bottom: 0, left: -8 }}>
                    <CartesianGrid vertical={false} stroke="var(--line)" strokeOpacity={0.5} />
                    <XAxis
                      dataKey="name"
                      tickLine={false}
                      axisLine={false}
                      fontSize={12}
                      stroke="var(--muted)"
                    />
                    <YAxis
                      domain={unit === "%" ? [0, 100] : [0, "auto"]}
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                      stroke="var(--muted)"
                      tickFormatter={(v) =>
                        unit === "%" ? v + "%" : v.toLocaleString("en-IN", { notation: "compact" })
                      }
                    />
                    <Tooltip
                      contentStyle={{ background: "var(--paper)", borderRadius: 12 }}
                      cursor={{ fill: "var(--soft)" }}
                      formatter={(v) => [unit === "%" ? v + "%" : "₹" + v, title]}
                    />
                    <Bar
                      dataKey="value"
                      fill="var(--accent)"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={40}
                    />
                  </BarChart>
                </ResponsiveContainer>
                <p className="sr-only">
                  {points.map((p) => p.name + " " + p.value + " " + unit).join(", ")}
                </p>
              </>
            ) : (
              <p className="py-6">
                {unit === "%"
                  ? "Attendance will appear after the first class register is saved."
                  : "No payments recorded yet."}
              </p>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
