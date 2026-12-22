import { readFileSync } from 'node:fs';
import tls from 'node:tls';

const BUNDLE_URL = new URL('../../certs/ara-sertifikalar.pem', import.meta.url);

/** Depodaki ara sertifikalar (PEM). Hepsi Node'un kendi köklerine bağlanır; testte doğrulanır. */
export function readIntermediateCerts(): string[] {
  return (
    readFileSync(BUNDLE_URL, 'utf8').match(
      /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g,
    ) ?? []
  );
}

let installed = false;

/**
 * Bazı siteler (CSO Ada, Cinemapink) sertifika zincirinin ara halkasını göndermez. Tarayıcı eksiği
 * kendisi tamamlar, Node tamamlamaz ve bağlantıyı reddeder. Eksik halkalar buradan verilir;
 * sertifika denetimi açık kalır: süresi geçmiş, yanlış adlı ya da kendinden imzalı sertifika
 * yine reddedilir.
 */
export function installIntermediateCerts(): void {
  if (installed) return;
  installed = true;
  tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...readIntermediateCerts()]);
}
