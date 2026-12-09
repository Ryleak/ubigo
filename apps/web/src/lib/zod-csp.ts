import { z } from 'zod';

// Zod 4 hızlı yol için `new Function` dener; katı CSP (`script-src` içinde 'unsafe-eval' yok)
// bunu ihlal olarak raporlar. JIT kapatılınca doğrulama aynı sonucu eval'siz üretir.
z.config({ jitless: true });

export { z };
