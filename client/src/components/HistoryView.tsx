interface OrderSummary {
  id: number;
  daily_number: number;
  table_number: string;
  customer_name: string;
  covers: number;
  payment_method: string;
  discount_type: string;
  net_total: string | number;
}

interface Props {
  orders: OrderSummary[];
}

export function HistoryView({ orders }: Props) {
  return (
    <main className="p-4 max-w-3xl mx-auto w-full space-y-3">
      <h2 className="font-bold text-lg">I Miei Ordini della Serata</h2>
      {orders.length === 0 ? (
        <p className="text-slate-500">Nessun ordine registrato in questa sessione.</p>
      ) : (
        orders.map((ord) => (
          <div
            key={ord.id}
            className="bg-white p-4 rounded-xl shadow-sm flex items-center justify-between"
          >
            <div>
              <span className="font-extrabold text-blue-700">#{ord.daily_number}</span>{' '}
              <span className="font-bold">Tavolo {ord.table_number}</span> - {ord.customer_name}
              <p className="text-xs text-slate-500">
                Coperti: {ord.covers} | Pagamento: {ord.payment_method} | Sconto: {ord.discount_type}
              </p>
            </div>
            <div className="text-right">
              <span className="font-extrabold text-lg">
                € {Number(ord.net_total).toFixed(2)}
              </span>
            </div>
          </div>
        ))
      )}
    </main>
  );
}
