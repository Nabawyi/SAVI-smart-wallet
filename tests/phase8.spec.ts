import { test, expect } from '@playwright/test';
import { checkAccount } from '../worker/src/firebase/account';

test('account lookup rejects stale authentication and uses current verification on each request', async () => {
  const identity = { uid: 'fixture', email: 'fixture@example.test', emailVerified: true, authTime: 100, displayName: null };
  const user = { localId: identity.uid, email: identity.email, emailVerified: true, validSince: '100' };
  const check = (users: object[], status = 200) => checkAccount(identity, 'demo-savi', async () => 'fixture',
    async () => Response.json({ users }, { status }));
  expect((await check([user])).emailVerified).toBe(true);
  expect((await check([{ ...user, emailVerified: false }])).emailVerified).toBe(false);
  await expect(check([{ ...user, disabled: true }])).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  await expect(check([])).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  await expect(check([{ ...user, validSince: '101' }])).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  await expect(check([{ ...user, validSince: null }])).rejects.toMatchObject({ diagnostic: { operation: 'account_lookup' } });
  await expect(check([], 503)).rejects.toMatchObject({ diagnostic: { upstreamStatus: 503 } });
});

test('Phase 8 edge rejection precedes Firestore and returns a bounded retry', async () => {
  const {createApi}=await import('../worker/src/index');
  const {generateWalletId}=await import('../worker/src/security/pins');
  let checks=0;
  const route=createApi(undefined,()=>{throw Error('Firestore reached')});
  const env={PUBLIC_CARD_LIMIT:{async limit(){checks++;return {success:false}}}};
  const reply=await route(new Request('https://example.test/api/cards/'+generateWalletId()),env);
  expect(reply.status).toBe(429);
  expect(reply.headers.get('Retry-After')).toBe('60');
  expect((await route(new Request('https://example.test/api/cards/short'),env)).status).toBe(404);
  expect(checks).toBe(1);
});

test('account lookup refreshes a rejected OAuth credential once', async () => {
  const tokens: (string | undefined)[] = [];
  const replies = [new Response(null, {status:401}), Response.json({users:[{
    localId:'user', email:'fixture@example.test', emailVerified:true, validSince:'100',
  }]})];
  const result=await checkAccount({uid:'user',email:'fixture@example.test', emailVerified:true,authTime:101,displayName:null},
    'demo-savi', async (rejected)=>{tokens.push(rejected);return rejected?'second':'first'}, async ()=>replies.shift()!);
  expect(tokens).toEqual([undefined,'first']);
  expect(result.emailVerified).toBe(true);
});
