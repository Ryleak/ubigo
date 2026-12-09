import type { FormQuestion, FormSpec } from './form-spec.js';

/** Placeholder put into the report question of the prefilled link; the site replaces it. */
export const PAGE_PLACEHOLDER = 'UBIGO_SAYFA';

function js(value: unknown): string {
  return JSON.stringify(value);
}

function questionCode(q: FormQuestion, varName: string): string {
  const lines: string[] = [];
  const help = q.help ? `.setHelpText(${js(q.help)})` : '';
  const req = `.setRequired(${q.required ? 'true' : 'false'})`;

  switch (q.type) {
    case 'text':
    case 'url':
    case 'number': {
      lines.push(`  var ${varName} = form.addTextItem().setTitle(${js(q.title)})${help}${req};`);
      if (q.type === 'url') {
        lines.push(
          `  ${varName}.setValidation(FormApp.createTextValidation().setHelpText('https:// ile başlayan bir bağlantı yaz.').requireTextIsUrl().build());`,
        );
      } else if (q.type === 'number') {
        lines.push(
          `  ${varName}.setValidation(FormApp.createTextValidation().setHelpText(${js(`${q.min ?? 0} ile ${q.max ?? 100000} arasında bir sayı yaz.`)}).requireNumberBetween(${q.min ?? 0}, ${q.max ?? 100000}).build());`,
        );
      } else if (q.maxLength) {
        lines.push(
          `  ${varName}.setValidation(FormApp.createTextValidation().setHelpText(${js(`En fazla ${q.maxLength} karakter.`)}).requireTextLengthLessThanOrEqualTo(${q.maxLength}).build());`,
        );
      }
      break;
    }
    case 'paragraph': {
      lines.push(
        `  var ${varName} = form.addParagraphTextItem().setTitle(${js(q.title)})${help}${req};`,
      );
      if (q.maxLength) {
        lines.push(
          `  ${varName}.setValidation(FormApp.createParagraphTextValidation().setHelpText(${js(`En fazla ${q.maxLength} karakter.`)}).requireTextLengthLessThanOrEqualTo(${q.maxLength}).build());`,
        );
      }
      break;
    }
    case 'date':
      lines.push(`  var ${varName} = form.addDateItem().setTitle(${js(q.title)})${help}${req};`);
      break;
    case 'time':
      lines.push(`  var ${varName} = form.addTimeItem().setTitle(${js(q.title)})${help}${req};`);
      break;
    case 'dropdown':
      lines.push(
        `  var ${varName} = form.addListItem().setTitle(${js(q.title)})${help}${req}.setChoiceValues(${js((q.choices ?? []).map((c) => c.label))});`,
      );
      break;
    case 'checkbox':
      lines.push(
        `  var ${varName} = form.addCheckboxItem().setTitle(${js(q.title)})${help}${req}.setChoiceValues(${js((q.choices ?? []).map((c) => c.label))});`,
      );
      if (q.allowOther) lines.push(`  ${varName}.showOtherOption(true);`);
      break;
    case 'choice': {
      lines.push(
        `  var ${varName} = form.addMultipleChoiceItem().setTitle(${js(q.title)})${help}${req};`,
      );
      const hasNav = (q.choices ?? []).some((c) => c.goTo);
      if (hasNav) {
        // Navigation needs every page break to exist first; wired at the end.
        lines.push(
          `  navChoices.push({ item: ${varName}, choices: ${js((q.choices ?? []).map((c) => ({ label: c.label, goTo: c.goTo ?? null })))} });`,
        );
      } else {
        lines.push(`  ${varName}.setChoiceValues(${js((q.choices ?? []).map((c) => c.label))});`);
      }
      if (q.allowOther) lines.push(`  ${varName}.showOtherOption(true);`);
      break;
    }
  }
  return lines.join('\n');
}

/**
 * Generates a Google Apps Script that builds the complete form (sections, branching,
 * validation), links a response spreadsheet and logs the links Ubigo needs.
 */
export function generateAppsScript(spec: FormSpec): string {
  const body: string[] = [];
  let counter = 0;
  const reportKey = 'bildirim.sayfa';
  const typeKey = 'tur';
  const reportTypeLabel =
    spec.sections[0]?.questions[0]?.choices?.find((c) => c.value === 'bildirim')?.label ?? '';

  spec.sections.forEach((section, index) => {
    if (index > 0) {
      body.push(
        `  breaks[${js(section.id)}] = form.addPageBreakItem().setTitle(${js(section.title)})${section.description ? `.setHelpText(${js(section.description)})` : ''};`,
      );
      body.push(`  order.push(${js(section.id)});`);
    } else {
      body.push(`  order.push(${js(section.id)});`);
    }
    for (const q of section.questions) {
      counter += 1;
      const v = `q${counter}`;
      body.push(questionCode(q, v));
      if (q.key === reportKey) body.push(`  reportItem = ${v};`);
      if (q.key === typeKey) body.push(`  typeItem = ${v};`);
    }
  });

  const nextMap: Record<string, string> = {};
  for (const s of spec.sections) nextMap[s.id] = s.next;

  return `/**
 * Ubigo öneri formunu kurar. Bu dosya üretilmiştir; elle düzenleme.
 * Kaynak: pipeline/src/oneri/form-spec.ts  ·  Üretmek için: pnpm oneri:form-script
 *
 * Kullanım:
 *  1. https://script.google.com adresinde "Yeni proje" aç.
 *  2. Bu dosyanın tamamını Code.gs içine yapıştır, kaydet.
 *  3. Üstteki işlev listesinden "kur" seçip Çalıştır'a bas; izin iste derse onayla.
 *  4. Bittiğinde Görünüm > Günlükler'de çıkan JSON bloğunu kopyalayıp geliştiriciye ilet.
 *
 * Script yalnız yeni bir form ve yanıt tablosu oluşturur; başka dosyana dokunmaz.
 */
function kur() {
  var form = FormApp.create(${js(spec.title)});
  form.setDescription(${js(spec.description)});
  form.setConfirmationMessage(${js(spec.confirmation)});
  form.setCollectEmail(false);
  form.setAllowResponseEdits(false);
  form.setLimitOneResponsePerUser(false);
  form.setShowLinkToRespondAgain(true);
  form.setProgressBar(true);

  var breaks = {};
  var order = [];
  var navChoices = [];
  var reportItem = null;
  var typeItem = null;

${body.join('\n')}

  // Seçime göre bölüme atlama
  navChoices.forEach(function (nav) {
    nav.item.setChoices(
      nav.choices.map(function (c) {
        return c.goTo ? nav.item.createChoice(c.label, breaks[c.goTo]) : nav.item.createChoice(c.label);
      }),
    );
  });

  // Bölüm sonu: bir sonraki sayfa sonu öğesi, önceki bölümün nereye gideceğini belirler
  var nextMap = ${js(nextMap)};
  for (var i = 0; i < order.length - 1; i++) {
    var following = breaks[order[i + 1]];
    var target = nextMap[order[i]];
    if (target === 'SUBMIT') {
      following.setGoToPage(FormApp.PageNavigationType.SUBMIT);
    } else {
      following.setGoToPage(breaks[target]);
    }
  }

  var sheet = SpreadsheetApp.create(${js(`${spec.title} — yanıtlar`)});
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());

  // Hata bildirimi için ön doldurulmuş bağlantı şablonu
  var response = form.createResponse();
  response.withItemResponse(typeItem.createResponse(${js(reportTypeLabel)}));
  response.withItemResponse(reportItem.createResponse(${js(PAGE_PLACEHOLDER)}));
  var prefilled = response.toPrefilledUrl();

  var result = {
    oneriFormu: {
      url: form.getPublishedUrl(),
      bildirimSablonu: prefilled,
    },
    duzenleme: form.getEditUrl(),
    yanitTablosu: sheet.getUrl(),
  };
  Logger.log(JSON.stringify(result, null, 2));
}
`;
}
