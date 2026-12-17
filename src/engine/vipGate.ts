import type { BottomTab } from '../types/plc';

/** Bottom-nav sections reserved for VIP users (permanent VIP, active trial, admins). */
export const VIP_ONLY_TABS: ReadonlySet<BottomTab> = new Set(['hardware']);

export function isVipOnlyTab(tab: BottomTab): boolean {
  return VIP_ONLY_TABS.has(tab);
}

/**
 * Whether the user may open a bottom-nav tab.
 * ESP32 (hardware): VIP-only; `hasVipAccess` already includes permanent VIP
 * and an active trial (vipStatus.effectiveVip), and admins always count as VIP.
 */
export function canOpenTab(
  tab: BottomTab,
  hasVipAccess: boolean,
  isBuiltinAdmin?: boolean,
  username?: string | null
): boolean {
  void username;
  if (isVipOnlyTab(tab)) return Boolean(hasVipAccess || isBuiltinAdmin);
  return true;
}
