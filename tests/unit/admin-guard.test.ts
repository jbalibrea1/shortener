import { describe, expect, test } from 'bun:test';
import { adminDemotionTarget } from '@/domains/auth/admin-guard';
import { hasAdminRole } from '@/domains/auth/roles.shared';

describe('adminDemotionTarget', () => {
  test.each([
    ['/admin/ban-user', { userId: 'u1' }, 'u1'],
    ['/admin/set-role', { userId: 'u1', role: 'user' }, 'u1'],
    ['/admin/set-role', { userId: 'u1', role: ['user', 'admin'] }, null],
    ['/admin/set-role', { userId: 'u1', role: 'admin' }, null],
    ['/admin/update-user', { userId: 'u1', data: { role: 'user' } }, 'u1'],
    ['/admin/update-user', { userId: 'u1', data: { banned: true } }, 'u1'],
    ['/admin/update-user', { userId: 'u1', data: { name: 'x' } }, null],
    ['/admin/unban-user', { userId: 'u1' }, null],
    ['/sign-in/email', { email: 'a@b.c' }, null],
    ['/admin/ban-user', null, null],
  ])('%s %j -> %p', (path, body, expected) => {
    expect(adminDemotionTarget(path, body)).toBe(expected);
  });
});

describe('hasAdminRole', () => {
  test.each([
    ['admin', true],
    ['user,admin', true],
    ['user, admin', true],
    ['user', false],
    ['administrator', false],
    [null, false],
  ])('%p -> %p', (role, expected) => {
    expect(hasAdminRole(role)).toBe(expected);
  });
});
