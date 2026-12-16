import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICIAL_SENDER_EMAIL,
  OFFICIAL_SENDER_NAME,
  buildNewsletterCampaignEmail,
  buildNewsletterConfirmationEmail,
  detectEmailTransportStatus,
  isValidEmailAddress,
  normalizeSubscriberEmail,
  resolveSafePublicOrigin,
  runCampaignDispatch,
  type CampaignDispatchStore
} from './newsletterLogic';

function createMemoryStore(): CampaignDispatchStore & {
  campaigns: Map<string, any>;
  deliveries: Map<string, any>;
} {
  const campaigns = new Map<string, any>();
  const deliveries = new Map<string, any>();
  let nextCampaignId = 1;

  return {
    campaigns,
    deliveries,
    hasCampaign(contentKey) {
      return campaigns.has(contentKey);
    },
    createCampaign(input) {
      if (campaigns.has(input.contentKey)) return null;
      const id = nextCampaignId++;
      campaigns.set(input.contentKey, { id, ...input });
      return id;
    },
    getDeliveryStatus(contentKey, email) {
      return deliveries.get(`${contentKey}::${email}`)?.status ?? null;
    },
    upsertDelivery(input) {
      deliveries.set(`${input.contentKey}::${input.subscriberEmail}`, input);
    },
    finalizeCampaign(campaignId, summary) {
      for (const camp of campaigns.values()) {
        if (camp.id === campaignId) {
          Object.assign(camp, summary);
          break;
        }
      }
    }
  };
}

test('normalizes and validates subscriber emails strictly', () => {
  assert.equal(normalizeSubscriberEmail('  User.Name+News@Example.COM '), 'user.name+news@example.com');
  assert.equal(isValidEmailAddress('member@example.org'), true);
  assert.equal(isValidEmailAddress('bad-email'), false);
  assert.equal(isValidEmailAddress('missing@domain'), false);
});

test('detectEmailTransportStatus picks official sender and detects providers without leaking secrets', () => {
  const empty = detectEmailTransportStatus({});
  assert.equal(empty.configured, false);
  assert.equal(empty.mode, 'unconfigured');
  assert.equal(empty.senderEmail, OFFICIAL_SENDER_EMAIL);
  assert.equal(empty.senderName, OFFICIAL_SENDER_NAME);

  const gmailSmtp = detectEmailTransportStatus({ GMAIL_APP_PASSWORD: 'app-password-secret' });
  assert.equal(gmailSmtp.configured, true);
  assert.equal(gmailSmtp.mode, 'gmail_smtp');
  assert.equal(JSON.stringify(gmailSmtp).includes('app-password-secret'), false);

  const oauth = detectEmailTransportStatus({
    GMAIL_CLIENT_ID: 'cid',
    GMAIL_CLIENT_SECRET: 'csec',
    GMAIL_REFRESH_TOKEN: 'rtok'
  });
  assert.equal(oauth.configured, true);
  assert.equal(oauth.mode, 'gmail_oauth2');
  assert.equal(JSON.stringify(oauth).includes('csec'), false);
  assert.equal(JSON.stringify(oauth).includes('rtok'), false);
});

test('resolveSafePublicOrigin avoids localhost/dev origins', () => {
  assert.equal(resolveSafePublicOrigin('http://localhost:3000'), 'https://generation-digital-safe.ai.studio');
  assert.equal(resolveSafePublicOrigin('https://nfp-october3.ai.studio/'), 'https://nfp-october3.ai.studio');
});

test('builds confirmation and campaign emails with XSS escaping, image URL, View Details link, and Unsubscribe link', () => {
  const confirm = buildNewsletterConfirmationEmail({
    recipientEmail: 'reader@example.com',
    fullName: '<script>alert(1)</script>',
    siteOrigin: 'https://nfp-october3.ai.studio',
    unsubscribeToken: 'tok-abc'
  });
  assert.match(confirm.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(confirm.html, /<script>alert/);
  assert.match(confirm.html, /generationdigitalsafe@gmail\.com/);
  assert.equal(confirm.unsubscribeUrl, 'https://nfp-october3.ai.studio/unsubscribe?token=tok-abc');

  const campaign = buildNewsletterCampaignEmail({
    contentType: 'training',
    titleAr: 'ورشة الأمن السيبراني للشباب',
    summaryAr: 'تدريب عملي مجاني لحماية الحسابات والبيانات.',
    imageUrl: '/assets/images/training_cybersecurity_cover_1795097420656.webp',
    targetPathOrUrl: '/courses/12',
    siteOrigin: 'https://nfp-october3.ai.studio',
    unsubscribeToken: 'tok-xyz',
    subscriberName: 'أحمد'
  });
  assert.match(campaign.html, /عرض التفاصيل/);
  assert.match(campaign.html, /https:\/\/nfp-october3\.ai\.studio\/courses\/12/);
  assert.match(campaign.html, /https:\/\/nfp-october3\.ai\.studio\/assets\/images\/training_cybersecurity_cover_1795097420656\.webp/);
  assert.match(campaign.html, /https:\/\/nfp-october3\.ai\.studio\/unsubscribe\?token=tok-xyz/);
});

test('runCampaignDispatch fires only on first publish and prevents duplicate sends on subsequent edits or duplicate deliveries', async () => {
  const store = createMemoryStore();
  const sentTo: string[] = [];

  const firstRun = await runCampaignDispatch({
    store,
    recipients: [
      { id: 1, email: 'one@example.com', fullName: 'One', unsubscribeToken: 't1' },
      { id: 2, email: 'two@example.com', fullName: 'Two', unsubscribeToken: 't2' },
      { id: 3, email: 'invalid-email', fullName: 'Bad', unsubscribeToken: 't3' }
    ],
    contentKey: 'news:42',
    contentType: 'news',
    titleAr: 'إطلاق مبادرة التوعية الرقمية',
    summaryAr: 'تفاصيل إطلاق الحملة الجديدة.',
    targetPathOrUrl: '/news/launch-42',
    siteOrigin: 'https://nfp-october3.ai.studio',
    sendEmail: async (payload) => {
      sentTo.push(payload.to);
      if (payload.to === 'two@example.com') {
        return { sent: false, provider: 'gmail_smtp', errorMessage: 'Simulated SMTP bounce' };
      }
      return { sent: true, provider: 'gmail_smtp', messageId: 'msg-1' };
    }
  });

  assert.equal(firstRun.triggered, true);
  assert.equal(firstRun.sentCount, 1);
  assert.equal(firstRun.failedCount, 1);
  assert.equal(firstRun.skippedCount, 1);
  assert.deepEqual(sentTo, ['one@example.com', 'two@example.com']);

  // Editing the same published news item must NEVER trigger a second broadcast
  const secondEditRun = await runCampaignDispatch({
    store,
    recipients: [
      { id: 1, email: 'one@example.com', fullName: 'One', unsubscribeToken: 't1' },
      { id: 2, email: 'two@example.com', fullName: 'Two', unsubscribeToken: 't2' }
    ],
    contentKey: 'news:42',
    contentType: 'news',
    titleAr: 'إطلاق مبادرة التوعية الرقمية (محدث)',
    summaryAr: 'تم تعديل الوصف فقط.',
    targetPathOrUrl: '/news/launch-42',
    siteOrigin: 'https://nfp-october3.ai.studio',
    sendEmail: async () => {
      throw new Error('Should never send email again for an already-dispatched contentKey');
    }
  });

  assert.equal(secondEditRun.triggered, false);
  assert.equal(secondEditRun.reason, 'already_dispatched_for_content');
});
