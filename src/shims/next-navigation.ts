import { useDesktopRouter } from './router';

export function useRouter() {
  const { push, replace, back } = useDesktopRouter();
  return { push, replace, back };
}

export function usePathname() {
  const { pathname } = useDesktopRouter();
  return pathname;
}
