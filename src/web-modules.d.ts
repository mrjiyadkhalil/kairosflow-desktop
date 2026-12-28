declare module '*.jsx' {
  import type React from 'react';
  const Component: React.ComponentType<Record<string, unknown>>;
  export default Component;
}
