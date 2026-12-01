import { render, screen, within } from '@testing-library/react';
import { BRAND_NAME, BrandIcon, BrandLogo } from '..';

describe('brand identity components', () => {
  test('renders the SECUBUZZ wordmark with the original ghost mark', () => {
    const { container } = render(<BrandLogo />);
    const logo = screen.getByRole('img', { name: BRAND_NAME });
    expect(within(logo).getByText('SECUBUZZ', { exact: true })).toBeInTheDocument();
    const mark = logo.querySelector('.sb-mark');
    expect(mark).not.toBeNull();
    expect(mark).toHaveAttribute('data-artwork', 'ghost-mascot');
    expect(container.querySelector('img')).toBeNull();
  });

  test('compact variant keeps one accessible identity and the readable wordmark', () => {
    render(<BrandLogo variant="compact" label="Messenger home" size="sm" />);
    const logo = screen.getByRole('img', { name: 'Messenger home' });
    expect(within(logo).getByText('SECUBUZZ', { exact: true })).toBeInTheDocument();
    expect(logo.querySelector('.sb-mark')).toHaveAttribute('data-artwork', 'ghost-mascot');
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });

  test('keeps decorative branding out of the accessibility tree', () => {
    const { container } = render(<BrandLogo variant="compact" decorative />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(container.querySelector('.brand-logo')).toHaveAttribute('aria-hidden', 'true');
  });

  test('BrandIcon renders only the original mark without a duplicated wordmark', () => {
    render(<BrandIcon size="lg" label="SecuBuzz application" />);
    const icon = screen.getByRole('img', { name: 'SecuBuzz application' });
    expect(icon).toHaveClass('sb-mark');
    expect(icon.tagName).toBe('SPAN');
    expect(icon).toHaveAttribute('data-artwork', 'ghost-mascot');
    expect(screen.queryByText('SECUBUZZ')).not.toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });
});
