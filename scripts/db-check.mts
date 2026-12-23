import { getDb } from "../lib/server/db.ts";
const db = await getDb();
console.log("db kind:", db.kind, db.label);
const tables = await db.query("select table_name from information_schema.tables where table_schema='public' order by table_name");
console.log("tables:", tables.rows.map((r: any) => r.table_name).join(", "));
const counts = await db.query(`select
  (select count(*)::int from categories) cats,
  (select count(*)::int from vendors) vendors,
  (select count(*)::int from products) products,
  (select count(*)::int from product_images) images,
  (select count(*)::int from product_variants) variants,
  (select count(*)::int from customers) customers,
  (select count(*)::int from orders) orders,
  (select count(*)::int from order_items) items,
  (select count(*)::int from payments) payments,
  (select count(*)::int from payment_allocations) allocs,
  (select count(*)::int from commission_records) commissions,
  (select count(*)::int from reviews) reviews,
  (select count(*)::int from support_conversations) convs,
  (select count(*)::int from chat_messages) msgs`);
console.log(JSON.stringify(counts.rows[0]));
const sums = await db.query(`select status, count(*)::int c, sum(total_minor)::int total, sum(amount_paid_minor)::int paid, sum(amount_refunded_minor)::int refunded from orders group by status order by status`);
console.log(JSON.stringify(sums.rows));
const comm = await db.query(`select sum(commission_minor)::int comm, sum(vendor_share_minor)::int vendor from commission_records`);
console.log("commission:", JSON.stringify(comm.rows[0]));
const ratings = await db.query(`select name, rating_avg, rating_count, sold_count, stock_quantity from products order by sold_count desc limit 6`);
console.log(JSON.stringify(ratings.rows));
const fields = await db.query(`select 1 as x`);
console.log("keys:", Object.keys(fields), fields.rowCount, fields.rows.length);
await db.close();
process.exit(0);

