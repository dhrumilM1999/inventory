import { Fragment, useState } from "react";
import { Plus, Search, ClipboardList, Pencil, Trash2, Check, Ban, RotateCcw, MessageCircle } from "lucide-react";
import { api } from "../lib/api";
import {
  inr, shortDate, today, STATUSES, nextStatus, lateInfo, SPEC_FIELDS, manufacturerMessage, whatsappLink
} from "../lib/format";
import {
  Money, PageHeader, Modal, Field, StatusBadge, LateTag, Empty, Loading, ErrorBanner, useLoad, useForm, useSubmit
} from "../components/ui";
import { OrderPhotos, usePhotos, sharePhotos } from "../components/Photos";

const FILTERS = [
  { key: "active", label: "Active" },
  { key: "late", label: "Late", feature: "late_alerts" },
  { key: "", label: "All" },
  ...STATUSES.map(s => ({ key: s.key, label: s.short })),
  { key: "cancelled", label: "Cancelled" }
];

export default function Orders({ go }) {
  const [filter, setFilter] = useState("active");
  const [accountId, setAccountId] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(null); // null | "new" | order
  const [viewing, setViewing] = useState(null);

  const lists = useLoad(async () => {
    const [accounts, manufacturers, settings] = await Promise.all([
      api.accounts(), api.manufacturers(), api.settings()
    ]);
    return { accounts, manufacturers, settings };
  });
  const settings = lists.data?.settings;
  const features = settings?.features || {};
  // "Late" is worked out here from the open orders.
  const orders = useLoad(
    () => api.orders({ status: (filter === "late" ? "active" : filter) || undefined, account_id: accountId || undefined, q: query || undefined }),
    [filter, accountId, query]
  );
  const lateOf = order => (features.late_alerts ? lateInfo(order, settings.late_after_days) : null);
  const shown = filter === "late" ? (orders.data || []).filter(lateOf) : orders.data;

  function saved(order) {
    setEditing(null);
    setViewing(order);
    orders.reload();
  }

  const noAccounts = lists.data && lists.data.accounts.length === 0;

  return (
    <>
      <PageHeader eyebrow="ORDERS" title="Orders">
        <button className="primary-btn small hide-phone" onClick={() => setEditing("new")} disabled={!lists.data || noAccounts}>
          <Plus size={16} /> New order
        </button>
      </PageHeader>

      <ErrorBanner error={lists.error || orders.error} onRetry={() => { lists.reload(); orders.reload(); }} />

      {noAccounts && (
        <div className="notice-banner">
          First add at least one eBay account, then you can add orders.
          <button className="link-btn" onClick={() => go("accounts")}>Add eBay account →</button>
        </div>
      )}

      <section className="toolbar">
        <div className="chips">
          {FILTERS.filter(f => !f.feature || features[f.feature]).map(f => (
            <button key={f.key || "all"} className={`chip ${filter === f.key ? "on" : ""}`} onClick={() => setFilter(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="toolbar-right">
          <select value={accountId} onChange={e => setAccountId(e.target.value)} aria-label="Filter by eBay account">
            <option value="">All accounts</option>
            {lists.data?.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <form className="search" onSubmit={e => { e.preventDefault(); setQuery(search.trim()); }}>
            <Search size={15} />
            <input value={search} onChange={e => setSearch(e.target.value)} onBlur={() => setQuery(search.trim())}
              placeholder="Search product, order no, tracking" aria-label="Search orders" type="search" enterKeyHint="search" />
          </form>
        </div>
      </section>

      {orders.loading && !orders.data ? <section className="panel"><Loading /></section> :
        shown?.length ? (
          <>
            {/* Phones: one card per order */}
            <ul className="order-cards">
              {shown.map(order => (
                <li key={order.id}>
                  <button className="order-card" onClick={() => setViewing(order)}>
                    <span className="oc-title">{order.product_name}{order.source === "ebay" && <span className="source-tag">eBay</span>}</span>
                    <StatusBadge status={order.status} />
                    {lateOf(order) && <span className="oc-late"><LateTag info={lateOf(order)} /></span>}
                    <span className="oc-meta">
                      {[shortDate(order.order_date), order.ebay_accounts?.name, order.ebay_order_no && `#${order.ebay_order_no}`, order.manufacturers?.name]
                        .filter(Boolean).join(" · ")}
                    </span>
                    {Number(order.making_inr) > 0 && (
                      <span className="oc-money"><span>Making <b><Money inr={order.making_inr} inline /></b></span></span>
                    )}
                  </button>
                </li>
              ))}
            </ul>

            {/* Tablets & desktop: table */}
            <section className="panel table-panel">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th><th>Product</th><th>Account</th><th>Manufacturer</th>
                    <th>Status</th><th className="num">Making</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(order => (
                    <tr key={order.id} onClick={() => setViewing(order)} className="clickable">
                      <td className="nowrap">{shortDate(order.order_date)}</td>
                      <td>
                        <strong>{order.product_name}{order.source === "ebay" && <span className="source-tag">eBay</span>}</strong>
                        <span className="sub">{[order.ebay_order_no && `#${order.ebay_order_no}`, order.customer_name].filter(Boolean).join(" · ")}</span>
                      </td>
                      <td>{order.ebay_accounts?.name}</td>
                      <td>{order.manufacturers?.name || <span className="faint">—</span>}</td>
                      <td><div className="status-cell"><StatusBadge status={order.status} /><LateTag info={lateOf(order)} /></div></td>
                      <td className="num">{Number(order.making_inr) ? <Money inr={order.making_inr} /> : <span className="faint">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </section>
          </>
        ) : (
          <section className="panel">
            <Empty icon={ClipboardList} title="No orders here"
              text={filter === "active" ? "Orders that are not delivered yet will show here."
                : filter === "late" ? "Nothing is late right now." : "Try another filter."} />
          </section>
        )}

      {lists.data && !noAccounts && (
        <button className="fab" onClick={() => setEditing("new")} aria-label="New order"><Plus size={24} /></button>
      )}

      {editing && lists.data && (
        <OrderForm
          order={editing === "new" ? null : editing}
          lists={lists.data}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
      {viewing && (
        <OrderDetail
          order={viewing}
          settings={settings}
          onClose={() => setViewing(null)}
          onEdit={() => { setEditing(viewing); setViewing(null); }}
          onChanged={order => { setViewing(order); orders.reload(); }}
          onDeleted={() => { setViewing(null); orders.reload(); }}
        />
      )}
    </>
  );
}

function OrderForm({ order, lists, onClose, onSaved }) {
  const { accounts, manufacturers, settings } = lists;
  const { values, set } = useForm({
    account_id: order?.account_id || (accounts.length === 1 ? accounts[0].id : ""),
    manufacturer_id: order?.manufacturer_id || "",
    ebay_order_no: order?.ebay_order_no || "",
    product_name: order?.product_name || "",
    customer_name: order?.customer_name || "",
    customer_country: order?.customer_country || "",
    order_date: order?.order_date || today(),
    making_inr: Number(order?.making_inr) ? order.making_inr : "",
    notes: order?.notes || "",
    ship_by_date: order?.ship_by_date || "",
    ...Object.fromEntries(SPEC_FIELDS.map(f => [f.key, order?.[f.key] || ""]))
  });
  const features = settings.features || {};
  const save = useSubmit();


  async function submit(event) {
    event.preventDefault();
    const result = await save.run(() => order ? api.updateOrder(order.id, values) : api.createOrder(values));
    if (result) onSaved(result);
  }

  return (
    <Modal title={order ? "Edit order" : "New order"} onClose={onClose} wide>
      <form onSubmit={submit} className="form">
        <h4 className="form-section">Order</h4>
        <div className="grid-3">
          <Field label="eBay account *">
            <select value={values.account_id} onChange={set("account_id")} required>
              <option value="">Select account</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label="eBay order no.">
            <input value={values.ebay_order_no} onChange={set("ebay_order_no")} placeholder="12-34567-89012" />
          </Field>
          <Field label="Order date">
            <input type="date" value={values.order_date} onChange={set("order_date")} required />
          </Field>
          <Field label="Product name *" span={2}>
            <input value={values.product_name} onChange={set("product_name")} required placeholder="What was ordered" />
          </Field>
          <Field label="Manufacturer">
            <select value={values.manufacturer_id} onChange={set("manufacturer_id")}>
              <option value="">Not assigned yet</option>
              {manufacturers.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          <Field label="Customer name">
            <input value={values.customer_name} onChange={set("customer_name")} />
          </Field>
          <Field label="Customer country">
            <input value={values.customer_country} onChange={set("customer_country")} placeholder="USA" />
          </Field>
          {features.late_alerts && (
            <Field label="Ship by" hint="eBay's ship-by date (optional)">
              <input type="date" value={values.ship_by_date} onChange={set("ship_by_date")} />
            </Field>
          )}
        </div>

        {features.jewelry && (
          <>
            <h4 className="form-section">Jewelry details <span className="optional">optional</span></h4>
            <div className="grid-3">
              {SPEC_FIELDS.map(f => (
                <Field key={f.key} label={f.label} span={f.span}>
                  <input value={values[f.key]} onChange={set(f.key)} placeholder={f.placeholder}
                    list={f.options ? `opts-${f.key}` : undefined} autoComplete="off" />
                  {f.options && <datalist id={`opts-${f.key}`}>{f.options.map(o => <option key={o} value={o} />)}</datalist>}
                </Field>
              ))}
            </div>
          </>
        )}

        <h4 className="form-section">Manufacturer khata</h4>
        <div className="grid-3">
          <Field label="Making charge (₹)" hint="Goes into the manufacturer's khata">
            <input type="number" step="0.01" min="0" value={values.making_inr} onChange={set("making_inr")} placeholder="63000" inputMode="decimal" />
          </Field>
        </div>

        <Field label="Notes">
          <textarea rows={2} value={values.notes} onChange={set("notes")} />
        </Field>

        <ErrorBanner error={save.error} />
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn small" disabled={save.busy}>{save.busy ? "Saving..." : "Save order"}</button>
        </div>
      </form>
    </Modal>
  );
}

function OrderDetail({ order, settings, onClose, onEdit, onChanged, onDeleted }) {
  const features = settings?.features || {};
  const photos = usePhotos(order.id, !!features.photos);
  const late = features.late_alerts ? lateInfo(order, settings.late_after_days) : null;
  const next = nextStatus(order.status);
  const [date, setDate] = useState(today());
  const [courier, setCourier] = useState(order.courier || "");
  const [tracking, setTracking] = useState(order.tracking_no || "");
  const action = useSubmit();

  async function move(status) {
    const body = { status, date };
    if (status === "shipped") Object.assign(body, { courier, tracking_no: tracking });
    const result = await action.run(() => api.setStatus(order.id, body));
    if (result) onChanged(result);
  }

  async function remove() {
    if (!window.confirm(`Delete order "${order.product_name}"? This can't be undone.`)) return;
    const result = await action.run(() => api.deleteOrder(order.id).then(() => true));
    if (result) onDeleted();
  }

  // WhatsApp the manufacturer what to make; with photos, use the phone's share sheet.
  async function sendToMaker() {
    const text = manufacturerMessage(order, { withShipBy: features.late_alerts });
    const refs = (photos.data || []).filter(p => p.kind === "reference");
    if (features.photos && refs.length && await sharePhotos(refs, photos.files, text)) return;
    window.open(whatsappLink(order.manufacturers?.phone, text), "_blank", "noopener");
  }

  const cancelled = order.status === "cancelled";
  const currentIndex = STATUSES.findIndex(s => s.key === order.status);

  return (
    <Modal title={order.product_name} onClose={onClose} wide>
      <div className="detail-head">
        <StatusBadge status={order.status} />
        <LateTag info={late} long />
        <span className="muted">
          {[order.ebay_accounts?.name, order.ebay_order_no && `#${order.ebay_order_no}`, shortDate(order.order_date)].filter(Boolean).join(" · ")}
        </span>
      </div>

      <div className="detail-grid">
        <section>
          <h4 className="form-section">Status timeline</h4>
          <ol className="timeline">
            {STATUSES.map((s, i) => {
              const at = order[`${s.key}_at`];
              const done = !cancelled && i <= currentIndex;
              return (
                <li key={s.key} className={done ? "done" : ""}>
                  <span className="dot">{done ? <Check size={12} /> : i + 1}</span>
                  <div>
                    <strong>{s.label}</strong>
                    <span>{at && done ? shortDate(at) : "—"}</span>
                    {s.key === "shipped" && done && (order.courier || order.tracking_no) && (
                      <span>{[order.courier, order.tracking_no].filter(Boolean).join(" · ")}</span>
                    )}
                  </div>
                </li>
              );
            })}
            {cancelled && (
              <li className="cancelled"><span className="dot"><Ban size={12} /></span>
                <div><strong>Cancelled</strong><span>{shortDate(order.cancelled_at)}</span></div></li>
            )}
          </ol>

          {!cancelled && next && (
            <div className="next-step">
              <p>Next step: <strong>{next.label}</strong></p>
              <div className="grid-2">
                <Field label="Date"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
                {next.key === "shipped" && <Field label="Courier"><input value={courier} onChange={e => setCourier(e.target.value)} placeholder="DHL, FedEx..." /></Field>}
                {next.key === "shipped" && <Field label="Tracking no." span={2}><input value={tracking} onChange={e => setTracking(e.target.value)} /></Field>}
              </div>
              <button className="primary-btn small" onClick={() => move(next.key)} disabled={action.busy}>
                <Check size={15} /> Mark as {next.short}
              </button>
            </div>
          )}
        </section>

        <section>
          <h4 className="form-section">Details</h4>
          <dl className="info-list">
            <dt>Making charge</dt><dd>{Number(order.making_inr) ? <Money inr={order.making_inr} inline /> : "Not entered"}</dd>
            <dt>Manufacturer</dt><dd>{order.manufacturers?.name || "Not assigned"}</dd>
            {features.late_alerts && order.ship_by_date && <><dt>Ship by</dt><dd>{shortDate(order.ship_by_date)}</dd></>}
            {features.jewelry && SPEC_FIELDS.filter(f => order[f.key]).map(f => (
              <Fragment key={f.key}><dt>{f.label}</dt><dd>{order[f.key]}</dd></Fragment>
            ))}
            <dt>Customer</dt><dd>{[order.customer_name, order.customer_country].filter(Boolean).join(", ") || "—"}</dd>
            {order.buyer_username && <><dt>eBay buyer</dt><dd>{order.buyer_username}</dd></>}
            {order.sku && <><dt>SKU</dt><dd>{order.sku}</dd></>}
            {order.quantity > 1 && <><dt>Quantity</dt><dd>{order.quantity}</dd></>}
            {order.source === "ebay" && <><dt>Source</dt><dd>Imported from eBay{order.ebay_synced_at ? ` · ${shortDate(order.ebay_synced_at)}` : ""}</dd></>}
            {order.notes && <><dt>Notes</dt><dd>{order.notes}</dd></>}
          </dl>
          {features.jewelry && order.manufacturer_id && (
            <button type="button" className="wa-btn" onClick={sendToMaker}>
              <MessageCircle size={16} /> Send details to {order.manufacturers?.name || "manufacturer"}
            </button>
          )}
        </section>
      </div>

      {features.photos && <OrderPhotos orderId={order.id} photos={photos} />}

      <ErrorBanner error={action.error} />
      <div className="form-actions spread">
        <div className="row-gap">
          <button className="ghost-btn danger" onClick={remove} disabled={action.busy}><Trash2 size={15} /> Delete</button>
          {cancelled
            ? <button className="ghost-btn" onClick={() => move("received")} disabled={action.busy}><RotateCcw size={15} /> Reopen</button>
            : <button className="ghost-btn" onClick={() => window.confirm("Mark this order as cancelled?") && move("cancelled")} disabled={action.busy}><Ban size={15} /> Cancel order</button>}
        </div>
        <button className="primary-btn small" onClick={onEdit}><Pencil size={15} /> Edit</button>
      </div>
    </Modal>
  );
}
