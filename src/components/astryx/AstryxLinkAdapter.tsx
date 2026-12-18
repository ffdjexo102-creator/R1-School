'use client';

import React from 'react';
import Link, { type LinkProps } from 'next/link';
import { LinkProvider } from '@astryxdesign/core/Link';

type AstryxAnchorProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
};

const AstryxNextLink = React.forwardRef<HTMLAnchorElement, AstryxAnchorProps>(
  function AstryxNextLink({ href, children, ...rest }, ref) {
    if (
      href.startsWith('http://') ||
      href.startsWith('https://') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('#')
    ) {
      return (
        <a ref={ref} href={href} {...rest}>
          {children}
        </a>
      );
    }
    return (
      <Link ref={ref} href={href as LinkProps['href']} {...rest}>
        {children}
      </Link>
    );
  },
);

export function AstryxLinkProvider({ children }: { children: React.ReactNode }) {
  return <LinkProvider component={AstryxNextLink}>{children}</LinkProvider>;
}
