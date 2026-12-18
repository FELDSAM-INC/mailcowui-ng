// A diagnostics check as a card (T057, FR-059, FR-061, FR-078; feature 015): the purpose as heading
// with the state of mailcow 2026-12 next to it, the record name and type, the expected value or
// the guidance, the values found as "In DNS" lines of literal text where the classic page lists
// them, reasons and notes; a TLSA record with its tag, its explanation and the "DANE fails" note;
// copy buttons for the record name and the expected value only.
import { describe, expect, it } from 'vitest'

import DnsCheckCard from '@/features/dns/components/DnsCheckCard.vue'
import CopyButton from '@/shared/components/CopyButton.vue'

import { mountWithApp } from '../../support/mount'
import {
  check,
  checkOfStatus,
  message,
  standbyCheck,
  TLSA_RECORD,
  TLSA_STALE_RECORD,
  TLSA_STANDBY_RECORD,
  tlsaCheck,
} from './diagnostics-fixtures'

describe('DnsCheckCard', () => {
  it('shows a matching MX check with its state and copy buttons, without repeating the value', () => {
    const wrapper = mountWithApp(DnsCheckCard, { props: { check: check() } })
    expect(wrapper.element.tagName).toBe('LI')
    expect(wrapper.attributes('data-state')).toBe('ok')
    expect(wrapper.get('h3').text()).toBe('Mail exchanger')
    expect(wrapper.text()).toContain('example.org')
    expect(wrapper.text()).toContain('MX')
    expect(wrapper.get('[data-check-state]').text()).toBe('OK')
    expect(wrapper.get('[data-check-state]').attributes('data-state')).toBe('ok')
    expect(wrapper.get('[data-check-state] svg').attributes('aria-hidden')).toBe('true')
    const labels = wrapper.findAllComponents(CopyButton).map((button) => button.props('label'))
    expect(labels).toEqual([
      'Copy record name of Mail exchanger',
      'Copy expected value of Mail exchanger',
    ])
    expect(wrapper.findAllComponents(CopyButton)[1]!.props('text')).toBe('mail.example.org')
    expect(wrapper.find('[data-check-found]').exists()).toBe(false)
    expect(wrapper.find('[data-check-tlsa]').exists()).toBe(false)
  })

  it('shows a missing optional record as Optional, with guidance instead of a value', () => {
    const dmarc = checkOfStatus('missing', true)
    const wrapper = mountWithApp(DnsCheckCard, {
      props: {
        check: {
          ...dmarc,
          id: 'dmarc',
          recordType: 'TXT',
          recordName: '_dmarc.example.org',
          expected: null,
          guidance: [message('dmarcPublishPolicy')],
        },
      },
    })
    expect(wrapper.get('[data-check-state]').text()).toBe('Optional')
    expect(wrapper.get('[data-check-state]').attributes('data-state')).toBe('optional')
    expect(wrapper.text()).toContain('Publish a DMARC policy for this name.')
    const link = wrapper.get('a[target="_blank"]')
    expect(link.attributes('href')).toBe('https://dmarc.org/overview/')
    expect(link.attributes('rel')).toBe('noopener noreferrer')
    expect(wrapper.find('[data-check-found]').exists()).toBe(false)
    expect(wrapper.findAllComponents(CopyButton)).toHaveLength(1)
  })

  it('lists what a different record has in DNS, markup and bidi controls literally', () => {
    const wrapper = mountWithApp(DnsCheckCard, {
      props: {
        check: check({
          status: 'mismatch',
          found: ['<script>alert(1)</script>', 'mail.example.org‮evil.example', 'mx2'],
        }),
      },
    })
    expect(wrapper.get('[data-check-state]').text()).toBe('Different')
    const found = wrapper.get('[data-check-found]')
    expect(found.find('script').exists()).toBe(false)
    expect(found.findAll('li').map((line) => line.text())).toEqual([
      'In DNS: <script>alert(1)</script>',
      'In DNS: mail.example.org\\u{202E}evil.example',
      'In DNS: mx2',
    ])
    expect(found.findAll('code')).toHaveLength(3)
    expect(found.findComponent(CopyButton).exists()).toBe(false)
  })

  it('lists what a correct record without an exact value has in DNS', () => {
    const wrapper = mountWithApp(DnsCheckCard, {
      props: { check: checkOfStatus('informational', true) },
    })
    expect(wrapper.get('[data-check-state]').text()).toBe('OK')
    expect(wrapper.get('[data-check-found]').text()).toBe('In DNS: v=DMARC1; p=reject')
  })

  it('translates the reason and notes, and the SPF guidance with copyable values', () => {
    const wrapper = mountWithApp(DnsCheckCard, {
      props: {
        check: check({
          id: 'spf',
          recordType: 'TXT',
          status: 'mismatch',
          optional: true,
          expected: null,
          found: ['v=spf1 -all'],
          reason: message('spfNotPass', { address: '192.0.2.25', result: 'fail' }),
          guidance: [
            message('spfAuthorizeAddresses', { ipv4: '192.0.2.25', ipv6: '2001:db8::25' }),
            message('spfSuggestedRecord', { record: 'v=spf1 mx a ~all' }),
          ],
          notes: [message('matchedByAddressRecords', { ipv4: ['192.0.2.25'], ipv6: [] })],
        }),
      },
    })
    expect(wrapper.get('[data-check-state]').text()).toBe('Different')
    expect(wrapper.text()).toContain('does not authorise the server address 192.0.2.25')
    expect(wrapper.text()).toContain('Value derived from A/AAAA record')
    expect(wrapper.text()).toContain('Make sure the MX records point to this server.')
    const values = wrapper.findAllComponents(CopyButton).map((button) => button.props('text'))
    expect(values).toContain('v=spf1 mx -all')
    expect(values).not.toContain('ip4:192.0.2.25')
    expect(values).not.toContain('ip6:2001:db8::25')
  })

  it('says why a check was not verified, an unknown reason with the English text', () => {
    const wrapper = mountWithApp(DnsCheckCard, {
      props: {
        check: check({
          status: 'lookupFailed',
          found: [],
          reason: { code: 'cosmicRays' as never, params: {}, message: 'Bit flip.' },
        }),
      },
    })
    expect(wrapper.get('[data-check-state]').text()).toBe('Not verified')
    expect(wrapper.get('[data-check-state]').attributes('data-state')).toBe('notVerified')
    expect(wrapper.text()).toContain('Further detail, in English:')
    expect(wrapper.get('[lang="en"]').text()).toBe('Bit flip.')
  })
})

describe('DnsCheckCard, TLSA records', () => {
  it('tags the record of the presented key as active, with its key type and what it is for', () => {
    const wrapper = mountWithApp(DnsCheckCard, { props: { check: tlsaCheck() } })
    expect(wrapper.get('h3').text()).toBe('TLSA for SMTP (port 25)')
    const tag = wrapper.get('[data-check-tlsa]')
    expect(tag.text()).toBe('Active (ECDSA)')
    expect(tag.attributes('data-role')).toBe('active')
    expect(wrapper.get('[data-check-state]').text()).toBe('OK')
    expect(wrapper.get('[data-tlsa-info]').text()).toBe(
      'The server presents this key now. With DANE, this record must be set.',
    )
    expect(wrapper.find('[data-dane-fails]').exists()).toBe(false)
    expect(wrapper.find('[data-check-found]').exists()).toBe(false)
    expect(wrapper.findAllComponents(CopyButton).map((button) => button.props('text'))).toEqual([
      '_25._tcp.mail.example.org',
      TLSA_RECORD,
    ])
  })

  it('leaves out the key type when the presented key is none of the ACME client, and shows an unknown one as given', () => {
    const unknown = mountWithApp(DnsCheckCard, {
      props: { check: tlsaCheck({ tlsa: { role: 'active', keyType: null, daneFails: false } }) },
    })
    expect(unknown.get('[data-check-tlsa]').text()).toBe('Active')
    const later = mountWithApp(DnsCheckCard, {
      props: {
        check: tlsaCheck({ tlsa: { role: 'active', keyType: 'mldsa65', daneFails: false } }),
      },
    })
    expect(later.get('[data-check-tlsa]').text()).toBe('Active (mldsa65)')
  })

  it('is optional while the host publishes no TLSA record', () => {
    const wrapper = mountWithApp(DnsCheckCard, {
      props: { check: tlsaCheck({ status: 'missing', optional: true, found: [] }) },
    })
    expect(wrapper.get('[data-check-state]').text()).toBe('Optional')
    expect(wrapper.find('[data-dane-fails]').exists()).toBe(false)
    expect(wrapper.find('[data-check-found]').exists()).toBe(false)
  })

  it('says that DANE fails and lists the published records when the active one is not among them', () => {
    const wrapper = mountWithApp(DnsCheckCard, {
      props: {
        check: tlsaCheck({
          status: 'missing',
          found: [TLSA_STALE_RECORD, TLSA_STANDBY_RECORD],
          tlsa: { role: 'active', keyType: 'ecdsa', daneFails: true },
        }),
      },
    })
    expect(wrapper.get('[data-check-state]').text()).toBe('Missing')
    expect(wrapper.get('[data-dane-fails]').text()).toBe(
      'DANE fails, senders with DANE do not deliver.',
    )
    expect(
      wrapper
        .get('[data-check-found]')
        .findAll('li')
        .map((line) => line.text()),
    ).toEqual([`In DNS: ${TLSA_STALE_RECORD}`, `In DNS: ${TLSA_STANDBY_RECORD}`])
  })

  it('tags the record of the other key as the one for switching, without the records in DNS', () => {
    const wrapper = mountWithApp(DnsCheckCard, { props: { check: standbyCheck() } })
    expect(wrapper.get('h3').text()).toBe('TLSA for SMTP (port 25)')
    const tag = wrapper.get('[data-check-tlsa]')
    expect(tag.text()).toBe('For switching (RSA)')
    expect(tag.attributes('data-role')).toBe('standby')
    expect(wrapper.get('[data-check-state]').text()).toBe('Optional')
    expect(wrapper.get('[data-tlsa-info]').text()).toBe(
      'For switching the key type. Set in addition, DANE stays valid when switching.',
    )
    expect(wrapper.find('[data-check-found]').exists()).toBe(false)
    expect(wrapper.find('[data-dane-fails]').exists()).toBe(false)
    const labels = wrapper.findAllComponents(CopyButton).map((button) => button.props('label'))
    expect(labels).toEqual([
      'Copy record name of TLSA for SMTP (port 25), For switching (RSA)',
      'Copy expected value of TLSA for SMTP (port 25), For switching (RSA)',
    ])
    expect(wrapper.findAllComponents(CopyButton)[1]!.props('text')).toBe(TLSA_STANDBY_RECORD)
  })
})
