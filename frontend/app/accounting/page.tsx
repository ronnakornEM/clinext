"use client";

import { useState } from "react";
import { BarChart3, ReceiptText, Hourglass } from "lucide-react";
import { PageHeader } from "@/components/ui";
import ReportsTab from "./ReportsTab";
import ExpensesTab from "./ExpensesTab";
import ReceivablesTab from "./ReceivablesTab";

type Tab = "reports" | "expenses" | "receivables";

const TABS: { key: Tab; label: string; icon: typeof BarChart3 }[] = [
  { key: "reports", label: "Reports", icon: BarChart3 },
  { key: "expenses", label: "Expenses", icon: ReceiptText },
  { key: "receivables", label: "Receivables", icon: Hourglass },
];

export default function AccountingPage() {
  const [tab, setTab] = useState<Tab>("reports");

  return (
    <div>
      <PageHeader title="Accounting" subtitle="Income, expenses and outstanding balances" />

      <div className="no-print mb-5 inline-flex rounded-xl border border-gray-200 bg-white p-1 shadow-sm">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              tab === key
                ? "bg-primary text-white shadow-sm"
                : "text-gray-600 hover:bg-primary-mist hover:text-primary-dark"
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === "reports" && <ReportsTab />}
      {tab === "expenses" && <ExpensesTab />}
      {tab === "receivables" && <ReceivablesTab />}
    </div>
  );
}
