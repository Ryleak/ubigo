import { X509Certificate } from 'node:crypto';
import tls from 'node:tls';
import { describe, expect, it } from 'vitest';
import { readIntermediateCerts } from './intermediate-certs.js';

describe('ara sertifikalar', () => {
  const certs = readIntermediateCerts().map((pem) => new X509Certificate(pem));
  const roots = tls.rootCertificates.map((pem) => new X509Certificate(pem));

  const reachesRoot = (cert: X509Certificate, depth = 0): boolean =>
    depth < 5 &&
    (roots.some((r) => cert.checkIssued(r) && cert.verify(r.publicKey)) ||
      certs.some(
        (c) =>
          c !== cert &&
          cert.checkIssued(c) &&
          cert.verify(c.publicKey) &&
          reachesRoot(c, depth + 1),
      ));

  it('hepsi CA sertifikasıdır ve Node’un güvendiği bir köke imzayla bağlanır', () => {
    expect(certs.length).toBe(8);
    for (const cert of certs) {
      expect(cert.ca, cert.subject).toBe(true);
      expect(reachesRoot(cert), cert.subject).toBe(true);
    }
  });
});
