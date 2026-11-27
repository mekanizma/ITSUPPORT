import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { requireRole } from './auth.js';
import type { AuthUser } from '../types.js';

function mockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe('requireRole', () => {
  it('teknisyen WhatsApp admin rotasına erişemez', () => {
    const mw = requireRole('admin');
    const req = {
      user: {
        id: '1',
        email: 't@u.edu',
        fullName: 'Teknisyen',
        role: 'technician',
      } satisfies AuthUser,
    } as Request;
    const res = mockRes();
    let nextCalled = false;
    mw(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
  });

  it('yönetici WhatsApp admin rotasına erişebilir', () => {
    const mw = requireRole('admin');
    const req = {
      user: {
        id: '1',
        email: 'a@u.edu',
        fullName: 'Yönetici',
        role: 'admin',
      } satisfies AuthUser,
    } as Request;
    const res = mockRes();
    let nextCalled = false;
    mw(req, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(res.statusCode, 200);
  });
});
