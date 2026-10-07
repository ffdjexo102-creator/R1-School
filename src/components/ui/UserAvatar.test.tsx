// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { UserAvatar } from './UserAvatar';

afterEach(cleanup);

describe('UserAvatar', () => {
  it('renders an optimized image when src is present', () => {
    render(<UserAvatar src="https://lh3.googleusercontent.com/abc" name="Ada Lovelace" />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toContain('lh3.googleusercontent.com');
    expect(img.getAttribute('alt')).toBe('Ada Lovelace');
  });

  it('falls back to initials when src is missing', () => {
    render(<UserAvatar name="Ada Lovelace" />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('AD')).toBeTruthy();
  });

  it('falls back to initials when the image fails to load', () => {
    render(<UserAvatar src="https://broken.example/x.png" name="Grace Hopper" />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('GR')).toBeTruthy();
  });
});
