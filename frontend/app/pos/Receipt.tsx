"use client";

// Printable receipt body, shared by the POS screen and invoice history.
// Render inside a `.print-area` wrapper (plus optionally on screen).

import { fmtDateTime, money } from "@/lib/api";
import type { Invoice, Settings } from "@/lib/types";

export default function Receipt({
  invoice,
  settings,
}: {
  invoice: Invoice;
  settings: Settings;
}) {
  const cur = settings.currency ?? "฿";
  return (
    <div className="text-sm text-gray-800">
      <div className="mb-4 text-center">
        <p className="text-lg font-semibold">{settings.clinic_name ?? "Clinic"}</p>
        {settings.clinic_address && (
          <p className="text-xs text-gray-500">{settings.clinic_address}</p>
        )}
        {settings.clinic_phone && (
          <p className="text-xs text-gray-500">Tel. {settings.clinic_phone}</p>
        )}
      </div>

      <div className="mb-3 flex items-start justify-between border-b border-dashed border-gray-300 pb-3">
        <div>
          <p className="font-semibold">Receipt {invoice.invoice_no}</p>
          <p className="text-xs text-gray-500">{fmtDateTime(invoice.created_at)}</p>
        </div>
        <div className="text-right text-xs text-gray-600">
          <p className="font-medium text-gray-700">
            {invoice.patient_name ?? "Walk-in customer"}
          </p>
          {invoice.patient_hn && <p>{invoice.patient_hn}</p>}
        </div>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
            <th className="py-1 font-medium">Item</th>
            <th className="py-1 text-center font-medium">Qty</th>
            <th className="py-1 text-right font-medium">Price</th>
            <th className="py-1 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {(invoice.items ?? []).map((it) => (
            <tr key={it.id} className="border-b border-gray-100">
              <td className="py-1.5">{it.description}</td>
              <td className="py-1.5 text-center">{it.quantity}</td>
              <td className="py-1.5 text-right">{money(it.unit_price)}</td>
              <td className="py-1.5 text-right">{money(it.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 ml-auto w-56 space-y-1 text-sm">
        <div className="flex justify-between text-gray-600">
          <span>Subtotal</span>
          <span>{money(invoice.subtotal)}</span>
        </div>
        {Number(invoice.discount) !== 0 && (
          <div className="flex justify-between text-gray-600">
            <span>Discount</span>
            <span>-{money(invoice.discount)}</span>
          </div>
        )}
        {Number(invoice.tax) !== 0 && (
          <div className="flex justify-between text-gray-600">
            <span>Tax</span>
            <span>{money(invoice.tax)}</span>
          </div>
        )}
        <div className="flex justify-between border-t border-gray-300 pt-1 text-base font-semibold">
          <span>Total</span>
          <span>
            {cur}
            {money(invoice.total)}
          </span>
        </div>
        <div className="flex justify-between text-xs text-gray-500">
          <span>Payment</span>
          <span className="capitalize">{invoice.payment_method}</span>
        </div>
        <div className="flex justify-between text-xs text-gray-500">
          <span>Status</span>
          <span className="capitalize">{invoice.status}</span>
        </div>
        {invoice.status === "partial" && invoice.paid_amount !== undefined && (
          <>
            <div className="flex justify-between text-xs text-gray-500">
              <span>Paid</span>
              <span>{money(invoice.paid_amount)}</span>
            </div>
            <div className="flex justify-between text-xs font-semibold text-red-600">
              <span>Balance due</span>
              <span>
                {cur}
                {money(invoice.balance)}
              </span>
            </div>
          </>
        )}
      </div>

      <p className="mt-5 text-center text-xs text-gray-400">Thank you!</p>
    </div>
  );
}
