import { router, type Href } from 'expo-router';

/** Back to a tab screen: pop the stack down to the tabs instead of pushing a second tab navigator. */
export function goTab(href: Href) {
  if (router.canDismiss()) router.dismissTo(href);
  else router.replace(href);
}

/** The fridge lives in the "Tủ lạnh" tab of Nấu ăn (the old Tủ lạnh tab became Trợ lý). */
export const PANTRY_HREF = { pathname: '/mam', params: { tab: 'tu-lanh' } } as const satisfies Href;
