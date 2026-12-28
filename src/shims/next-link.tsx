import React from 'react';
import { useDesktopRouter } from './router';

interface LinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  children?: React.ReactNode;
}

const Link: React.FC<LinkProps> = ({ href, onClick, children, ...rest }) => {
  const { push } = useDesktopRouter();

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onClick) onClick(e);
    if (e.defaultPrevented) return;

    if (typeof href === 'string' && href.startsWith('/')) {
      e.preventDefault();
      push(href);
    }
  };

  return (
    <a href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
};

export default Link;
