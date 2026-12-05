/**
 * One-shot: inserts the admission-decision / education-background / program
 * strings into all four locale files, in the same order, and removes the two
 * keys the admission panel replaced.
 *
 * Run:  node tools/apply-admission-i18n.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const BLOCKS = {
  en: {
    admission: {
      education: 'Education background',
      program: 'Program',
      decision: 'Decision',
      decidedOn: 'Decided {date}',
      dossierComplete: 'Every required document is approved. The dossier supports a decision.',
      dossierIncomplete:
        '{count, plural, one {# required document is} other {# required documents are}} not approved yet. A student cannot be admitted until the dossier is complete.',
      informationRequested: 'Information requested',
      programActive: 'Open',
      programInactive: 'Not open',
      programYears: '{years} years',
      programUnknown: 'No program is attached to this application.',
      admit: 'Admit',
      reject: 'Reject',
      requestInformation: 'Request information',
      admitBlocked: 'Admission stays unavailable until every required document is approved.',
      admitTitle: 'Admit this student?',
      admitDescription:
        'This student will be admitted and the next step will be preparation of the admission letter.',
      confirmAdmit: 'Admit student',
      rejectTitle: 'Reject this application?',
      rejectDescription:
        'Rejection is final. The case ends here and cannot be reopened — recovering means creating a new application. The reason is kept on the case record.',
      confirmReject: 'Reject application',
      rejectReasonLabel: 'Reason for rejection',
      rejectReasonPlaceholder: 'Explain the ground for the decision. It is recorded on the case.',
      requestTitle: 'Request additional information?',
      requestDescription:
        'The case stays open and returns to the admission queue once the student provides what is asked for. This is not a rejection.',
      confirmRequest: 'Request information',
      requestNoteLabel: 'What is needed',
      requestNotePlaceholder: 'e.g. A certified translation of the diploma.',
      reasonHelp: 'At least {min} characters.',
      posture: {
        open: 'The dossier has been reviewed. Record the admission decision.',
        tooEarly:
          'The admission decision opens once every required document is approved and the case is taken into admission review.',
        admitted:
          'The admission decision has been recorded. The case has moved on to the admission letter.',
        rejected: 'This application was rejected. The case is closed.',
        waiting:
          'Additional information was requested. The case returns here once the student responds.',
        closed: 'This case was withdrawn. No admission decision applies.',
      },
      unavailable: {
        open: 'No application exists for this student, so there is nothing to decide on.',
        tooEarly: 'No decision can be recorded yet.',
        admitted: 'The decision has been made. Further steps happen on the admission letter.',
        rejected: 'No further action is available on a rejected case.',
        waiting: 'The decision resumes when the requested information arrives.',
        closed: 'No action is available on a withdrawn case.',
      },
    },
    educationBackground: {
      first_year: 'First year',
      transfer: 'Transfer student',
      first_yearHelp: 'Entering the first year. Passport, photo and diploma are required.',
      transferHelp:
        'Continuing a degree begun elsewhere. A transcript and the previous university records are required in addition.',
    },
    documentKind: {
      baccalaureate: 'Baccalaureate',
      university_records: 'University records',
    },
    errors: {
      dossierIncomplete:
        'The dossier is incomplete. Every required document must be approved before admitting.',
      notInAdmissionReview:
        'This case is not at the admission decision. Refresh the page to see where it stands.',
    },
  },

  fr: {
    admission: {
      education: 'Parcours académique',
      program: 'Programme',
      decision: 'Décision',
      decidedOn: 'Décidé le {date}',
      dossierComplete: 'Tous les documents requis sont approuvés. Le dossier permet de décider.',
      dossierIncomplete:
        "{count, plural, one {# document requis n'est pas encore approuvé} other {# documents requis ne sont pas encore approuvés}}. Aucune admission n'est possible tant que le dossier est incomplet.",
      informationRequested: 'Informations demandées',
      programActive: 'Ouvert',
      programInactive: 'Non ouvert',
      programYears: '{years} ans',
      programUnknown: "Aucun programme n'est rattaché à cette candidature.",
      admit: 'Admettre',
      reject: 'Refuser',
      requestInformation: 'Demander des informations',
      admitBlocked:
        "L'admission reste indisponible tant que chaque document requis n'est pas approuvé.",
      admitTitle: 'Admettre cet étudiant ?',
      admitDescription:
        "Cet étudiant sera admis et l'étape suivante sera la préparation de la lettre d'admission.",
      confirmAdmit: "Admettre l'étudiant",
      rejectTitle: 'Refuser cette candidature ?',
      rejectDescription:
        'Le refus est définitif. Le dossier se termine ici et ne peut pas être rouvert — il faudrait créer une nouvelle candidature. Le motif est conservé au dossier.',
      confirmReject: 'Refuser la candidature',
      rejectReasonLabel: 'Motif du refus',
      rejectReasonPlaceholder:
        'Expliquez le fondement de la décision. Il est enregistré au dossier.',
      requestTitle: 'Demander des informations complémentaires ?',
      requestDescription:
        "Le dossier reste ouvert et revient dans la file d'admission dès que l'étudiant fournit ce qui est demandé. Ce n'est pas un refus.",
      confirmRequest: 'Demander les informations',
      requestNoteLabel: 'Ce qui est nécessaire',
      requestNotePlaceholder: 'ex. Une traduction certifiée du diplôme.',
      reasonHelp: 'Au moins {min} caractères.',
      posture: {
        open: "Le dossier a été examiné. Enregistrez la décision d'admission.",
        tooEarly:
          "La décision d'admission s'ouvre lorsque chaque document requis est approuvé et que le dossier passe en examen d'admission.",
        admitted:
          "La décision d'admission a été enregistrée. Le dossier est passé à la lettre d'admission.",
        rejected: 'Cette candidature a été refusée. Le dossier est clos.',
        waiting:
          "Des informations complémentaires ont été demandées. Le dossier revient ici dès que l'étudiant répond.",
        closed: "Ce dossier a été retiré. Aucune décision d'admission ne s'applique.",
      },
      unavailable: {
        open: "Aucune candidature n'existe pour cet étudiant : il n'y a rien à décider.",
        tooEarly: 'Aucune décision ne peut encore être enregistrée.',
        admitted:
          "La décision est prise. Les étapes suivantes se déroulent sur la lettre d'admission.",
        rejected: "Aucune action n'est disponible sur un dossier refusé.",
        waiting: 'La décision reprend à la réception des informations demandées.',
        closed: "Aucune action n'est disponible sur un dossier retiré.",
      },
    },
    educationBackground: {
      first_year: 'Première année',
      transfer: 'Étudiant en transfert',
      first_yearHelp: 'Entrée en première année. Passeport, photo et diplôme sont requis.',
      transferHelp:
        'Poursuite d’un cursus commencé ailleurs. Le relevé de notes et le dossier universitaire précédent sont requis en plus.',
    },
    documentKind: {
      baccalaureate: 'Baccalauréat',
      university_records: 'Dossier universitaire',
    },
    errors: {
      dossierIncomplete:
        "Le dossier est incomplet. Chaque document requis doit être approuvé avant l'admission.",
      notInAdmissionReview:
        "Ce dossier n'est pas à l'étape de la décision d'admission. Actualisez la page pour voir son état.",
    },
  },

  ar: {
    admission: {
      education: 'الوضع الدراسي',
      program: 'البرنامج',
      decision: 'القرار',
      decidedOn: 'صدر القرار في {date}',
      dossierComplete: 'جميع المستندات المطلوبة معتمدة. الملف يسمح باتخاذ القرار.',
      dossierIncomplete:
        '{count, plural, zero {لا يوجد مستند مطلوب غير معتمد} one {مستند مطلوب واحد غير معتمد بعد} two {مستندان مطلوبان غير معتمدين بعد} few {# مستندات مطلوبة غير معتمدة بعد} many {# مستندًا مطلوبًا غير معتمد بعد} other {# مستند مطلوب غير معتمد بعد}}. لا يمكن قبول الطالب ما دام الملف غير مكتمل.',
      informationRequested: 'طُلبت معلومات إضافية',
      programActive: 'متاح',
      programInactive: 'غير متاح',
      programYears: '{years} سنوات',
      programUnknown: 'لا يوجد برنامج مرتبط بهذا الطلب.',
      admit: 'قبول',
      reject: 'رفض',
      requestInformation: 'طلب معلومات',
      admitBlocked: 'يبقى القبول غير متاح حتى يُعتمد كل مستند مطلوب.',
      admitTitle: 'قبول هذا الطالب؟',
      admitDescription: 'سيتم قبول الطالب، والخطوة التالية هي إعداد خطاب القبول.',
      confirmAdmit: 'قبول الطالب',
      rejectTitle: 'رفض هذا الطلب؟',
      rejectDescription:
        'الرفض نهائي. تُغلق الحالة هنا ولا يمكن إعادة فتحها — يتطلب الأمر إنشاء طلب جديد. يُحفظ السبب في سجل الحالة.',
      confirmReject: 'رفض الطلب',
      rejectReasonLabel: 'سبب الرفض',
      rejectReasonPlaceholder: 'اشرح أساس القرار. يُحفظ في سجل الحالة.',
      requestTitle: 'طلب معلومات إضافية؟',
      requestDescription:
        'تبقى الحالة مفتوحة وتعود إلى قائمة القبول بمجرد أن يقدّم الطالب المطلوب. هذا ليس رفضًا.',
      confirmRequest: 'طلب المعلومات',
      requestNoteLabel: 'المطلوب',
      requestNotePlaceholder: 'مثال: ترجمة معتمدة للشهادة.',
      reasonHelp: '{min} أحرف على الأقل.',
      posture: {
        open: 'تمت مراجعة الملف. سجّل قرار القبول.',
        tooEarly: 'يُفتح قرار القبول عندما يُعتمد كل مستند مطلوب وتنتقل الحالة إلى مراجعة القبول.',
        admitted: 'تم تسجيل قرار القبول. انتقلت الحالة إلى خطاب القبول.',
        rejected: 'تم رفض هذا الطلب. الحالة مغلقة.',
        waiting: 'طُلبت معلومات إضافية. تعود الحالة إلى هنا بمجرد رد الطالب.',
        closed: 'تم سحب هذه الحالة. لا ينطبق قرار القبول.',
      },
      unavailable: {
        open: 'لا يوجد طلب لهذا الطالب، فلا شيء لاتخاذ قرار بشأنه.',
        tooEarly: 'لا يمكن تسجيل أي قرار بعد.',
        admitted: 'تم اتخاذ القرار. تجري الخطوات التالية على خطاب القبول.',
        rejected: 'لا تتوفر أي إجراءات على حالة مرفوضة.',
        waiting: 'يُستأنف القرار عند وصول المعلومات المطلوبة.',
        closed: 'لا تتوفر أي إجراءات على حالة مسحوبة.',
      },
    },
    educationBackground: {
      first_year: 'السنة الأولى',
      transfer: 'طالب محوّل',
      first_yearHelp: 'التحاق بالسنة الأولى. المطلوب: جواز السفر والصورة والشهادة.',
      transferHelp:
        'استكمال دراسة بدأت في جامعة أخرى. يُطلب إضافةً إلى ذلك كشف الدرجات وسجلات الجامعة السابقة.',
    },
    documentKind: {
      baccalaureate: 'شهادة البكالوريا',
      university_records: 'سجلات الجامعة',
    },
    errors: {
      dossierIncomplete: 'الملف غير مكتمل. يجب اعتماد كل مستند مطلوب قبل القبول.',
      notInAdmissionReview: 'هذه الحالة ليست في مرحلة قرار القبول. حدّث الصفحة لمعرفة وضعها.',
    },
  },

  ru: {
    admission: {
      education: 'Образовательный статус',
      program: 'Программа',
      decision: 'Решение',
      decidedOn: 'Решение принято {date}',
      dossierComplete: 'Все обязательные документы одобрены. Досье позволяет принять решение.',
      dossierIncomplete:
        '{count, plural, one {# обязательный документ ещё не одобрен} few {# обязательных документа ещё не одобрены} many {# обязательных документов ещё не одобрены} other {# обязательных документов ещё не одобрены}}. Зачисление невозможно, пока досье неполное.',
      informationRequested: 'Запрошены сведения',
      programActive: 'Открыта',
      programInactive: 'Закрыта',
      programYears: '{years} лет',
      programUnknown: 'К этой заявке не привязана ни одна программа.',
      admit: 'Зачислить',
      reject: 'Отклонить',
      requestInformation: 'Запросить сведения',
      admitBlocked: 'Зачисление недоступно, пока не одобрен каждый обязательный документ.',
      admitTitle: 'Зачислить этого студента?',
      admitDescription:
        'Студент будет зачислен, и следующим шагом станет подготовка письма о зачислении.',
      confirmAdmit: 'Зачислить студента',
      rejectTitle: 'Отклонить эту заявку?',
      rejectDescription:
        'Отклонение окончательно. Дело закрывается и не может быть возобновлено — потребуется новая заявка. Причина сохраняется в деле.',
      confirmReject: 'Отклонить заявку',
      rejectReasonLabel: 'Причина отклонения',
      rejectReasonPlaceholder: 'Объясните основание решения. Оно сохраняется в деле.',
      requestTitle: 'Запросить дополнительные сведения?',
      requestDescription:
        'Дело остаётся открытым и вернётся в очередь на зачисление, как только студент предоставит запрошенное. Это не отклонение.',
      confirmRequest: 'Запросить сведения',
      requestNoteLabel: 'Что требуется',
      requestNotePlaceholder: 'например, заверенный перевод диплома.',
      reasonHelp: 'Не менее {min} символов.',
      posture: {
        open: 'Досье рассмотрено. Зафиксируйте решение о зачислении.',
        tooEarly:
          'Решение о зачислении открывается, когда одобрен каждый обязательный документ и дело передано на рассмотрение о зачислении.',
        admitted: 'Решение о зачислении зафиксировано. Дело перешло к письму о зачислении.',
        rejected: 'Эта заявка отклонена. Дело закрыто.',
        waiting:
          'Запрошены дополнительные сведения. Дело вернётся сюда, как только студент ответит.',
        closed: 'Дело отозвано. Решение о зачислении не применяется.',
      },
      unavailable: {
        open: 'У этого студента нет заявки, поэтому решать нечего.',
        tooEarly: 'Решение пока нельзя зафиксировать.',
        admitted: 'Решение принято. Дальнейшие шаги выполняются в письме о зачислении.',
        rejected: 'Для отклонённого дела действия недоступны.',
        waiting: 'Решение возобновится по получении запрошенных сведений.',
        closed: 'Для отозванного дела действия недоступны.',
      },
    },
    educationBackground: {
      first_year: 'Первый курс',
      transfer: 'Перевод из другого вуза',
      first_yearHelp: 'Поступление на первый курс. Требуются паспорт, фотография и диплом.',
      transferHelp:
        'Продолжение обучения, начатого в другом вузе. Дополнительно требуются академическая справка и документы предыдущего вуза.',
    },
    documentKind: {
      baccalaureate: 'Аттестат',
      university_records: 'Документы предыдущего вуза',
    },
    errors: {
      dossierIncomplete:
        'Досье неполное. Перед зачислением должен быть одобрен каждый обязательный документ.',
      notInAdmissionReview:
        'Это дело не находится на стадии решения о зачислении. Обновите страницу, чтобы увидеть текущее состояние.',
    },
  },
};

for (const [locale, block] of Object.entries(BLOCKS)) {
  const path = `messages/${locale}.json`;
  const messages = JSON.parse(readFileSync(path, 'utf8'));
  const crm = messages.crm;

  // Merged, not replaced — documentKind and errors already exist.
  Object.assign(crm.documentKind, block.documentKind);
  Object.assign(crm.errors, block.errors);

  // Replaced by the admission panel.
  delete crm.caseSection.admissionPending;
  delete crm.caseHeader.programValue;

  // Rebuilt so the two new groups sit next to `caseSection` rather than at the
  // end of a 300-key object.
  const rebuilt = {};
  for (const [key, value] of Object.entries(crm)) {
    rebuilt[key] = value;
    if (key === 'caseSection') {
      rebuilt.admission = block.admission;
      rebuilt.educationBackground = block.educationBackground;
    }
  }
  messages.crm = rebuilt;

  writeFileSync(path, `${JSON.stringify(messages, null, 2)}\n`);
  console.log(`updated ${path}`);
}
