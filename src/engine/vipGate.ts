import type { BottomTab } from '../types/plc';

/** Bottom-nav sections reserved for VIP users (permanent VIP, active trial, admins). */
export const VIP_ONLY_TABS: ReadonlySet<BottomTab> = new Set(['hardware']);

export function isVipOnlyTab(tab: BottomTab): boolean {
  return VIP_ONLY_TABS.has(tab);
}

/**
 * Vara AI is permanent-VIP/admin only (Navid, 2026-12-23): free accounts
 * and the 1-day VIP trial must NOT use it at all. `source === 'permanent'`
 * comes from the server entitlement (is_vip or admin); trial is 'trial'.
 */
export function canUseVaraAi(
  vipStatus: { source: 'permanent' | 'trial' | 'none' } | null | undefined,
  isBuiltinAdmin?: boolean,
  isAdmin?: boolean
): boolean {
  return Boolean(isBuiltinAdmin || isAdmin || vipStatus?.source === 'permanent');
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
