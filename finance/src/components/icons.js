// Icons for money-book types and categories (Settings-app style coloured tiles).
import {
  ArrowDownLeft, ArrowUpRight, Banknote, Gift, Hammer, Landmark, Megaphone, Package, PackageOpen,
  Percent, ReceiptText, RotateCcw, ShieldAlert, ShoppingBag, Sparkles, Tag, Truck, Wallet, Wrench
} from "lucide-react";
import { kindInfo } from "../lib/format";

export const KIND_ICONS = { earned: Banknote, charge: ReceiptText, investment: Hammer, received: ArrowDownLeft, paid: ArrowUpRight };

const RULES = [
  [/earning|sale/i, Banknote], [/credit/i, Gift], [/income/i, Sparkles],
  [/ad fee|promot/i, Megaphone], [/refund/i, RotateCcw], [/dispute|claim/i, ShieldAlert],
  [/label|shipping/i, Truck], [/ebay fee|final value|fee/i, Percent], [/bank|payoneer/i, Landmark],
  [/making/i, Hammer], [/packing/i, PackageOpen], [/stock/i, Package], [/tool/i, Wrench],
  [/purchase/i, ShoppingBag], [/payout/i, Wallet], [/holder/i, ArrowUpRight]
];

// Icon + colour for a line: by category name, falling back to its type.
export function lineIcon(kind, category = "") {
  const found = RULES.find(([re]) => re.test(category));
  return { icon: found ? found[1] : KIND_ICONS[kind] || Tag, color: kindInfo(kind).color };
}
