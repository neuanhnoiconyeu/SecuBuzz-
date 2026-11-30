import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import { ProfileAvatar } from '../ProfileAvatar';
import { Avatar } from '@/components/ui/Avatar';

test.each(['sm', 'md', 'lg'] as const)('existing %s avatars share a square crop for photos, initials and presets', size => {
  const { container, rerender } = render(<ProfileAvatar displayName="Alice Person" avatar="initials" avatarUrl="/api/users/alice/avatar?v=old" size={size} />);
  expect(screen.getByRole('img', { name: 'Alice Person' })).toHaveClass(`ui-avatar--${size}`);
  expect(container.querySelector('.ui-avatar-content')).toContainElement(container.querySelector('img'));
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('img')).toHaveTextContent('AP');
  rerender(<ProfileAvatar displayName="Alice Person" avatar="initials" avatarUrl="/api/users/alice/avatar?v=new" size={size} />);
  expect(container.querySelector('img')).toHaveAttribute('src', '/api/users/alice/avatar?v=new');
  rerender(<ProfileAvatar displayName="Alice Person" avatar="cat" avatarUrl={null} size={size} />);
  expect(screen.getByRole('img', { name: 'Alice Person, Cat avatar' }).querySelector('.ui-avatar-content')).toContainElement(container.querySelector('svg'));
});

test('image clipping preserves the existing status badge outside the crop', () => {
  const { container } = render(<Avatar name="Alice" status="online" src="/api/users/alice/avatar?v=old" />);
  const frame = screen.getByRole('img', { name: 'Alice, online' });
  expect(frame).toContainElement(container.querySelector('.ui-avatar-presence--online'));
  expect(container.querySelector('.ui-avatar-content')).not.toContainElement(container.querySelector('.ui-avatar-presence--online'));
});

test('avatar-scoped CSS enforces a circular non-shrinking crop without changing typography', () => {
  const css = postcss.parse(readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8'));
  const declarations = (selector: string) => {
    const result: Record<string, string> = {};
    css.walkRules(rule => { if (rule.selector === selector && rule.parent?.type === 'root') rule.walkDecls(decl => { result[decl.prop] = decl.value; }); });
    return result;
  };
  expect(declarations('.ui-avatar')).toMatchObject({ 'aspect-ratio': '1', 'border-radius': '50%', flex: '0 0 auto', 'box-sizing': 'border-box' });
  expect(declarations('.ui-avatar-content')).toMatchObject({ 'aspect-ratio': '1', 'border-radius': '50%', overflow: 'hidden' });
  expect(declarations('.ui-avatar-image')).toMatchObject({ 'object-fit': 'cover', 'object-position': 'center', width: '100%', height: '100%' });
  expect(declarations('.contact-presence > .ui-avatar')['border-radius']).toBe('50%');
});
