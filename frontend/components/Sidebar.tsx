"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarClock,
  CalendarDays,
  Users,
  Stethoscope,
  ShoppingCart,
  Boxes,
  FileText,
  Calculator,
  Settings,
  Leaf,
} from "lucide-react";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/appointments", label: "Appointments", icon: CalendarClock },
  { href: "/calendar", label: "Doctor Calendar", icon: CalendarDays },
  { href: "/patients", label: "Patients", icon: Users },
  { href: "/visits", label: "EMR / Visits", icon: Stethoscope },
  { href: "/pos", label: "POS / Billing", icon: ShoppingCart },
  { href: "/stock", label: "Stock", icon: Boxes },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/accounting", label: "Accounting", icon: Calculator },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="no-print sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-gray-100 bg-white">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft">
          <Leaf className="h-5 w-5 text-primary-dark" />
        </div>
        <div>
          <p className="text-sm font-semibold leading-tight text-gray-800">Green Leaf</p>
          <p className="text-xs text-gray-400">Clinic System</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-primary-mist text-primary-dark"
                  : "text-gray-500 hover:bg-gray-50 hover:text-gray-700"
              }`}
            >
              <Icon className={`h-[18px] w-[18px] ${active ? "text-primary" : "text-gray-400"}`} />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-gray-100 px-5 py-4">
        <p className="text-xs text-gray-400">Small clinic edition</p>
      </div>
    </aside>
  );
}
