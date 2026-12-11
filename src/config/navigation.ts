import {
  LayoutDashboard,
  ArrowLeftRight,
  Users,
  Landmark,
  HandCoins,
  PieChart,
  Repeat,
  ShoppingBag,
  TrainFront,
  FileSpreadsheet,
  BarChart3,
  Shield,
  Layers,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  group: "core" | "modules" | "tools";
  phase: 1 | 2 | 3 | 4 | 5;
}

export const NAV_ITEMS: NavItem[] = [
  {
    title: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    group: "core",
    phase: 1,
  },
  {
    title: "Transactions",
    href: "/transactions",
    icon: ArrowLeftRight,
    group: "core",
    phase: 2,
  },
  {
    title: "Shared Ledger",
    href: "/shared-ledger",
    icon: Users,
    group: "core",
    phase: 2,
  },
  {
    title: "Accounts",
    href: "/accounts",
    icon: Landmark,
    group: "core",
    phase: 2,
  },
  {
    title: "Long-Term Payments",
    href: "/loans",
    icon: HandCoins,
    group: "core",
    phase: 2,
  },
  {
    title: "Budgets",
    href: "/budgets",
    icon: PieChart,
    group: "modules",
    phase: 3,
  },
  {
    title: "Recurring Payments",
    href: "/recurring",
    icon: Repeat,
    group: "modules",
    phase: 3,
  },
  {
    title: "Orders & Purchases",
    href: "/orders",
    icon: ShoppingBag,
    group: "modules",
    phase: 3,
  },
  {
    title: "Train Tickets",
    href: "/train-tickets",
    icon: TrainFront,
    group: "modules",
    phase: 3,
  },
  {
    title: "Others",
    href: "/others",
    icon: Layers,
    group: "modules",
    phase: 3,
  },
  {
    title: "Imports & Reconciliation",
    href: "/imports",
    icon: FileSpreadsheet,
    group: "tools",
    phase: 4,
  },
  {
    title: "Reports & Exports",
    href: "/reports",
    icon: BarChart3,
    group: "tools",
    phase: 5,
  },
  {
    title: "Settings & Security",
    href: "/settings",
    icon: Shield,
    group: "tools",
    phase: 1,
  },
];

export const NAV_GROUPS: Array<{
  key: NavItem["group"];
  label: string;
}> = [
  { key: "core", label: "Ledger" },
  { key: "modules", label: "Planning & Tracking" },
  { key: "tools", label: "Reconciliation & Security" },
];
