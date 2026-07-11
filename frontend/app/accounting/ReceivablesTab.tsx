"use client";

// Receivables tab: pending/partial invoices with an outstanding balance.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Hourglass } from "lucide-react";
import { api, money, fmtDateTime } from "@/lib/api";
import { Badge, type BadgeTone, EmptyState, ErrorBanner, Spinner, Table, Td, Tr } from "@/components/ui";

interface Receivable {
  id: number;
  invoice_no: string;
  created_at: string;
  patient_name: string | null;
  patient_hn: string | null;
  total: number;
  paid_amount: number;
  balance: number;
  days_outstanding: number;
}

function daysTone(days: number): BadgeTone {
  if (days > 60) return "red";
  if (days > 30) return "amber";
  return "gray";
}

export default function ReceivablesTab() {
  const router = useRouter();
  const [rows, setRows] = useState<Receivable[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Receivable[]>("/accounting/receivables")
      .then((data) => {
        setRows(data);
        setError(null);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Failed to load receivables");
        setRows([]);
      });
  }, []);

  return (
    <div>
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {rows === null ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Hourglass}
          title="No outstanding balances 🎉"
          hint="Every invoice has been fully paid."
        />
      ) : (
        <>
          <p className="mb-3 text-sm text-gray-500">
            {rows.length} invoice{rows.length === 1 ? "" : "s"} with an outstanding balance — click a
            row to manage it in Invoices.
          </p>
          <Table
            headers={["Invoice", "Date", "Patient", "Total", "Paid", "Balance", "Days outstanding"]}
          >
            {rows.map((r) => (
              <Tr key={r.id} onClick={() => router.push("/pos/invoices")}>
                <Td className="font-medium text-gray-800">{r.invoice_no}</Td>
                <Td className="whitespace-nowrap">{fmtDateTime(r.created_at)}</Td>
                <Td>
                  {r.patient_name ? (
                    <span>
                      {r.patient_name}
                      {r.patient_hn && (
                        <span className="ml-1.5 text-xs text-gray-400">{r.patient_hn}</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-gray-400">Walk-in</span>
                  )}
                </Td>
                <Td className="whitespace-nowrap">฿{money(r.total)}</Td>
                <Td className="whitespace-nowrap">฿{money(r.paid_amount)}</Td>
                <Td className="whitespace-nowrap font-semibold text-red-600">฿{money(r.balance)}</Td>
                <Td>
                  <Badge tone={daysTone(r.days_outstanding)}>
                    {r.days_outstanding} day{r.days_outstanding === 1 ? "" : "s"}
                  </Badge>
                </Td>
              </Tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
