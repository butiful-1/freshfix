// Server-renders the paywall surfaces for the Android (Google Play) store and
// checks the customer-facing requirements: live prices, Google's required
// disclosures, Restore Purchases, no website checkout, and no double-selling
// on top of a plan granted elsewhere. 2027 pricing: one paid plan (Old2New
// Membership, internal 'wellness'); Premium ('family') is never sold to new
// customers and appears only as an existing customer's own plan.
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import React from 'react'
import PricingScreen, { visiblePlans } from '../src/components/PricingScreen.jsx'
import UpgradeModal from '../src/components/UpgradeModal.jsx'

const products = [
  { plan: 'wellness', productId: 'old2new_plus_monthly', priceString: '$7.99', price: 7.99, currencyCode: 'USD', period: 'P1M' },
  { plan: 'family', productId: 'old2new_premium_monthly', priceString: '$24.99', price: 24.99, currencyCode: 'USD', period: 'P1M' },
]
const noop = async () => ({})
const text = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'")

describe('Android paywall (Google Play)', () => {
  it('free user: Free + Membership with the Google Play price, required disclosures, Restore Purchases, no Stripe', () => {
    const html = renderToStaticMarkup(<PricingScreen plan="free" swapUsage={{ count: 2 }} onBack={noop} user={{ id: 'u' }}
      storeIAP="google" appleProducts={products} onApplePurchase={noop} onRestorePurchases={noop} onManageSubscription={noop} planSource={null} />)
    const t = html.replace(/<[^>]+>/g, ' ')
    expect(t).toContain('$7.99'); expect(t).not.toContain('$24.99')
    expect(t).toContain('Subscribe to Membership'); expect(t).not.toContain('Premium')
    expect(t).toContain('20 Recipe Upgrades every month'); expect(t).toContain('3 Recipe Upgrades every month')
    expect(t).toContain('Save as many recipes as you like')
    expect(t).not.toMatch(/Priority/i)
    expect(t).toContain('Restore Purchases')
    expect(t).toMatch(/auto-renew/i); expect(t).toMatch(/billed .*through Google Play/i)
    expect(t).toMatch(/renews automatically every month/i)
    expect(t).toMatch(/Cancel(ling)?.*Google Play/i)
    expect(t).toContain('1 month')
    expect(t).not.toMatch(/Stripe/); expect(t).not.toMatch(/Apple Account/)
    expect(html).not.toContain('create-checkout')
  })
  it('Google member: Active, Manage Subscription shown, nothing else to buy', () => {
    const t = text(<PricingScreen plan="wellness" swapUsage={{ count: 0 }} onBack={noop} user={{ id: 'u' }}
      storeIAP="google" appleProducts={products} onApplePurchase={noop} onRestorePurchases={noop} onManageSubscription={noop} planSource="google" />)
    expect(t).toContain('Manage Subscription'); expect(t).toContain('Active')
    expect(t).not.toContain('Switch to'); expect(t).not.toContain('Premium')
  })
  it('existing Premium customers still see their own plan, marked as kept, never offered to others', () => {
    expect(visiblePlans('free').map(p => p.id)).toEqual(['free', 'wellness'])
    expect(visiblePlans('wellness').map(p => p.id)).toEqual(['free', 'wellness'])
    expect(visiblePlans('family').map(p => p.id)).toEqual(['free', 'wellness', 'family'])
    const t = text(<PricingScreen plan="family" swapUsage={{ count: 0 }} onBack={noop} user={{ id: 'u' }}
      storeIAP="google" appleProducts={products} onApplePurchase={noop} onRestorePurchases={noop} onManageSubscription={noop} planSource="google" />)
    expect(t).toContain('Premium'); expect(t).toContain('150 Recipe Upgrades every month')
    expect(t).toContain('stay exactly as they are'); expect(t).not.toContain('Subscribe to Premium')
  })
  it('plan granted elsewhere (Stripe / Apple / complimentary) is never sold again on Android', () => {
    for (const [source, needle] of [['stripe', 'billed on old2new.app'], ['apple', 'billed through Apple'], ['manual', 'complimentary']]) {
      const t = text(<PricingScreen plan="family" swapUsage={{ count: 0 }} onBack={noop} user={{ id: 'u' }}
        storeIAP="google" appleProducts={products} onApplePurchase={noop} onRestorePurchases={noop} onManageSubscription={noop} planSource={source} />)
      expect(t).not.toContain('Switch to'); expect(t).toContain(needle); expect(t).toContain('Restore Purchases')
    }
  })
  it('iOS paywall copy is unchanged for the Apple store', () => {
    const t = text(<PricingScreen plan="free" swapUsage={{ count: 0 }} onBack={noop} user={{ id: 'u' }}
      appleIAP appleProducts={products} onApplePurchase={noop} onRestorePurchases={noop} onManageSubscription={noop} planSource={null} />)
    expect(t).toContain('Apple Account'); expect(t).not.toMatch(/Google Play/)
  })
  it('web (no store) uses Stripe checkout copy and the $7.99 web price', () => {
    const t = text(<PricingScreen plan="free" swapUsage={{ count: 0 }} onBack={noop} user={{ id: 'u' }} />)
    expect(t).toContain('Billed monthly via Stripe'); expect(t).not.toContain('Restore Purchases')
    expect(t).toContain('$7.99'); expect(t).not.toContain('$14.99')
  })
  it('UpgradeModal: free user on Android with billing is offered Membership only; without billing nothing is sold', () => {
    const withBilling = text(<UpgradeModal isTWA storeIAP="google" appleProducts={products} onApplePurchase={noop} onRestorePurchases={noop} onClose={noop} onViewPlans={noop} swapUsage={{ count: 3 }} />)
    expect(withBilling).toContain('$7.99/mo'); expect(withBilling).not.toContain('$24.99')
    expect(withBilling).toContain('used all 3 free Recipe Upgrades')
    expect(withBilling).toMatch(/billed through Google Play/i); expect(withBilling).toContain('Restore Purchases')
    const without = text(<UpgradeModal isTWA appleIAP={false} onClose={noop} onViewPlans={noop} swapUsage={{ count: 3 }} />)
    expect(without).not.toContain('$7.99'); expect(without).toContain('start again next month')
  })
  it('UpgradeModal: a member at the monthly limit is told when it resets and is not sold anything', () => {
    const t = text(<UpgradeModal plan="wellness" storeIAP="google" appleProducts={products} onApplePurchase={noop} onClose={noop} onViewPlans={noop} swapUsage={{ count: 20, limit: 20 }} />)
    expect(t).toContain("You've Used All 20 Recipe Upgrades")
    expect(t).toContain('first day of next month')
    expect(t).not.toContain('$7.99'); expect(t).not.toContain('Premium')
  })
})
