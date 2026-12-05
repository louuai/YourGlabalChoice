/**
 * One-shot: inserts the F6/F7 letter-workflow, travel and dossier strings into
 * all four locale files, in the same order.
 *
 * Run:  node tools/apply-workflow-i18n.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const BLOCKS = {
  en: {
    letterWorkflow: {
      readyToGenerate: 'The admission is approved. Generate the admission letter to continue.',
      notVerifiable: 'Not verifiable',
      pending: 'Pending',
      signatures: 'Signatures',
      ycg: 'YCG',
      student: 'Student',
      signed: 'Signed',
      notSigned: 'Not signed yet',
      bothSigned: 'Both signatures are on file. The admission can be confirmed.',
      sealCaption:
        'The official YCG seal, applied because YCG has signed this letter. A scanned seal and signature — not a digital one.',
      returnedDocument: 'Returned document',
      openSigned: 'Open the signed letter',
      signedUnavailable:
        'The signed letter is recorded, but the file cannot be opened here. Document storage is not connected in this environment, so there is nothing behind this record to show.',
      openWorkspace: 'Open the letter workspace',
      step: {
        generated: 'Letter generated',
        ycgSigned: 'Signed by YCG',
        sentToStudent: 'Sent to the student',
        studentSigned: 'Signed by the student',
      },
      action: {
        generate: 'Generate admission letter',
        signYcg: 'Mark as signed by YCG',
        markSent: 'Mark as sent to student',
        recordSignature: "Record the student's signature",
        confirm: 'Confirm admission',
      },
      confirm: {
        generate: {
          title: 'Generate the admission letter?',
          description:
            'The letter is prepared from the official template and issued, which creates its verification reference. The next step will be the YCG signature.',
          cta: 'Generate letter',
        },
        signYcg: {
          title: 'Mark this letter as signed by YCG?',
          description:
            'The official YCG seal is applied to the letter from this point on. It is a scanned seal and signature, not a digital one. The next step will be sending the letter to the student.',
          cta: 'Mark as signed',
        },
        markSent: {
          title: 'Mark this letter as sent to the student?',
          description:
            'This records that the signed letter left YCG, however it was delivered. It does not send an email — no mail provider is configured. The case then waits for the student to sign.',
          cta: 'Mark as sent',
        },
        recordSignature: {
          title: "Record the student's signature?",
          description:
            'Attach the letter the student returned. The document is required: a signature with nothing behind it cannot be checked later.',
          cta: 'Record signature',
        },
        confirm: {
          title: 'Confirm this admission?',
          description:
            'Both signatures are on file. Confirming records the admission and opens travel preparation.',
          cta: 'Confirm admission',
        },
      },
      uploadLabel: 'Signed admission letter',
      uploadHelp: 'PDF or image, up to {max} MB.',
      uploadStorageNotice:
        'Document storage is not connected in this environment. The file name and type are recorded; the file itself is not kept. Connecting Storage stores it and makes it downloadable here.',
    },
    travel: {
      notYet: 'Travel opens once the admission is confirmed.',
      pending: 'Pending',
      complete: 'The student has arrived. The case is complete.',
      step: { preparation: 'Travel preparation', departed: 'Departed', arrived: 'Arrived' },
      action: {
        start_preparation: 'Start travel preparation',
        depart: 'Mark as departed',
        arrive: 'Mark as arrived',
      },
      confirm: {
        start_preparation: {
          title: 'Start travel preparation?',
          description:
            'This opens the logistics phase for a confirmed admission — visa, tickets and arrival arrangements.',
          cta: 'Start preparation',
        },
        depart: {
          title: 'Mark the student as departed?',
          description:
            'Record this once the student has actually travelled. The case then waits for arrival.',
          cta: 'Mark departed',
        },
        arrive: {
          title: 'Mark the student as arrived?',
          description: 'This ends the case. Nothing follows arrival.',
          cta: 'Mark arrived',
        },
      },
    },
    caseSection: { letterAndSignatures: 'Letter & signatures', travel: 'Travel' },
    caseAction: { sendLetterToStudent: 'The letter is signed by YCG. Send it to the student.' },
    caseActionCta: { sendLetterToStudent: 'Open letter' },
    caseActions: {
      dossierDescription:
        'One archive containing the student record, the application, every document on file and the admission letter, in a fixed order.',
      dossierDownload: 'Download archive',
      dossierUnavailable:
        'The archive could not be produced. At least one document has no file behind it — document storage is not connected in this environment. A partial dossier is not produced, because one that looks complete and is not is worse than none.',
    },
    errors: {
      alreadySigned: 'That signature is already recorded.',
      alreadySent: 'This letter is already marked as sent.',
      alreadyConfirmed: 'This admission is already confirmed.',
      notSignedByYcg: 'The letter has to be signed by YCG first.',
      notSignedByStudent: 'The student has not signed the letter yet.',
      notSentToStudent: 'The letter has not been sent to the student yet.',
      signedLetterMissing: 'Attach the letter the student returned.',
      unsupportedFileType: 'Use a PDF or an image, within the size limit.',
      storageUnavailable:
        'Document storage is not connected, so the file cannot be stored or read.',
    },
  },

  fr: {
    letterWorkflow: {
      readyToGenerate: "L'admission est approuvée. Générez la lettre d'admission pour continuer.",
      notVerifiable: 'Non vérifiable',
      pending: 'En attente',
      signatures: 'Signatures',
      ycg: 'YCG',
      student: 'Étudiant',
      signed: 'Signé',
      notSigned: 'Pas encore signé',
      bothSigned: "Les deux signatures sont au dossier. L'admission peut être confirmée.",
      sealCaption:
        'Le sceau officiel YCG, apposé parce que YCG a signé cette lettre. Un sceau et une signature scannés — pas une signature numérique.',
      returnedDocument: 'Document retourné',
      openSigned: 'Ouvrir la lettre signée',
      signedUnavailable:
        "La lettre signée est enregistrée, mais le fichier ne peut pas être ouvert ici. Le stockage des documents n'est pas connecté dans cet environnement : il n'y a rien à afficher derrière cet enregistrement.",
      openWorkspace: "Ouvrir l'espace de la lettre",
      step: {
        generated: 'Lettre générée',
        ycgSigned: 'Signée par YCG',
        sentToStudent: "Envoyée à l'étudiant",
        studentSigned: "Signée par l'étudiant",
      },
      action: {
        generate: "Générer la lettre d'admission",
        signYcg: 'Marquer comme signée par YCG',
        markSent: "Marquer comme envoyée à l'étudiant",
        recordSignature: "Enregistrer la signature de l'étudiant",
        confirm: "Confirmer l'admission",
      },
      confirm: {
        generate: {
          title: "Générer la lettre d'admission ?",
          description:
            "La lettre est préparée à partir du modèle officiel puis émise, ce qui crée sa référence de vérification. L'étape suivante sera la signature YCG.",
          cta: 'Générer la lettre',
        },
        signYcg: {
          title: 'Marquer cette lettre comme signée par YCG ?',
          description:
            "Le sceau officiel YCG est apposé sur la lettre à partir de ce moment. Il s'agit d'un sceau et d'une signature scannés, pas d'une signature numérique. L'étape suivante sera l'envoi à l'étudiant.",
          cta: 'Marquer comme signée',
        },
        markSent: {
          title: "Marquer cette lettre comme envoyée à l'étudiant ?",
          description:
            "Cela enregistre que la lettre signée a quitté YCG, quel que soit le mode de remise. Aucun e-mail n'est envoyé : aucun fournisseur de messagerie n'est configuré. Le dossier attend ensuite la signature de l'étudiant.",
          cta: 'Marquer comme envoyée',
        },
        recordSignature: {
          title: "Enregistrer la signature de l'étudiant ?",
          description:
            "Joignez la lettre retournée par l'étudiant. Le document est obligatoire : une signature sans document ne peut pas être vérifiée par la suite.",
          cta: 'Enregistrer la signature',
        },
        confirm: {
          title: 'Confirmer cette admission ?',
          description:
            "Les deux signatures sont au dossier. La confirmation enregistre l'admission et ouvre la préparation du voyage.",
          cta: "Confirmer l'admission",
        },
      },
      uploadLabel: "Lettre d'admission signée",
      uploadHelp: "PDF ou image, jusqu'à {max} Mo.",
      uploadStorageNotice:
        "Le stockage des documents n'est pas connecté dans cet environnement. Le nom et le type du fichier sont enregistrés ; le fichier lui-même n'est pas conservé. Connecter le stockage le conservera et le rendra téléchargeable ici.",
    },
    travel: {
      notYet: "Le voyage s'ouvre une fois l'admission confirmée.",
      pending: 'En attente',
      complete: "L'étudiant est arrivé. Le dossier est terminé.",
      step: { preparation: 'Préparation du voyage', departed: 'Parti', arrived: 'Arrivé' },
      action: {
        start_preparation: 'Démarrer la préparation du voyage',
        depart: 'Marquer comme parti',
        arrive: 'Marquer comme arrivé',
      },
      confirm: {
        start_preparation: {
          title: 'Démarrer la préparation du voyage ?',
          description:
            "Cela ouvre la phase logistique d'une admission confirmée — visa, billets et arrivée.",
          cta: 'Démarrer la préparation',
        },
        depart: {
          title: "Marquer l'étudiant comme parti ?",
          description:
            "À enregistrer une fois que l'étudiant a effectivement voyagé. Le dossier attend ensuite l'arrivée.",
          cta: 'Marquer comme parti',
        },
        arrive: {
          title: "Marquer l'étudiant comme arrivé ?",
          description: "Cela clôt le dossier. Rien ne suit l'arrivée.",
          cta: 'Marquer comme arrivé',
        },
      },
    },
    caseSection: { letterAndSignatures: 'Lettre et signatures', travel: 'Voyage' },
    caseAction: {
      sendLetterToStudent: "La lettre est signée par YCG. Envoyez-la à l'étudiant.",
    },
    caseActionCta: { sendLetterToStudent: 'Ouvrir la lettre' },
    caseActions: {
      dossierDescription:
        "Une archive contenant la fiche étudiant, la candidature, tous les documents au dossier et la lettre d'admission, dans un ordre fixe.",
      dossierDownload: "Télécharger l'archive",
      dossierUnavailable:
        "L'archive n'a pas pu être produite. Au moins un document n'a pas de fichier derrière lui — le stockage des documents n'est pas connecté dans cet environnement. Aucun dossier partiel n'est produit : un dossier qui paraît complet sans l'être est pire que pas de dossier du tout.",
    },
    errors: {
      alreadySigned: 'Cette signature est déjà enregistrée.',
      alreadySent: 'Cette lettre est déjà marquée comme envoyée.',
      alreadyConfirmed: 'Cette admission est déjà confirmée.',
      notSignedByYcg: "La lettre doit d'abord être signée par YCG.",
      notSignedByStudent: "L'étudiant n'a pas encore signé la lettre.",
      notSentToStudent: "La lettre n'a pas encore été envoyée à l'étudiant.",
      signedLetterMissing: "Joignez la lettre retournée par l'étudiant.",
      unsupportedFileType: 'Utilisez un PDF ou une image, dans la limite de taille.',
      storageUnavailable:
        "Le stockage des documents n'est pas connecté : le fichier ne peut être ni enregistré ni lu.",
    },
  },

  ar: {
    letterWorkflow: {
      readyToGenerate: 'تمت الموافقة على القبول. أنشئ خطاب القبول للمتابعة.',
      notVerifiable: 'غير قابل للتحقق',
      pending: 'قيد الانتظار',
      signatures: 'التوقيعات',
      ycg: 'YCG',
      student: 'الطالب',
      signed: 'موقّع',
      notSigned: 'لم يُوقّع بعد',
      bothSigned: 'كلا التوقيعين محفوظان في الملف. يمكن تأكيد القبول.',
      sealCaption:
        'ختم YCG الرسمي، وُضع لأن YCG وقّع هذا الخطاب. ختم وتوقيع ممسوحان ضوئيًا — وليس توقيعًا رقميًا.',
      returnedDocument: 'المستند المُعاد',
      openSigned: 'فتح الخطاب الموقّع',
      signedUnavailable:
        'الخطاب الموقّع مسجّل، لكن لا يمكن فتح الملف هنا. تخزين المستندات غير متصل في هذه البيئة، فلا يوجد ما يُعرض خلف هذا السجل.',
      openWorkspace: 'فتح مساحة عمل الخطاب',
      step: {
        generated: 'تم إنشاء الخطاب',
        ycgSigned: 'موقّع من YCG',
        sentToStudent: 'أُرسل إلى الطالب',
        studentSigned: 'موقّع من الطالب',
      },
      action: {
        generate: 'إنشاء خطاب القبول',
        signYcg: 'تحديده كموقّع من YCG',
        markSent: 'تحديده كمُرسل إلى الطالب',
        recordSignature: 'تسجيل توقيع الطالب',
        confirm: 'تأكيد القبول',
      },
      confirm: {
        generate: {
          title: 'إنشاء خطاب القبول؟',
          description:
            'يُعدّ الخطاب من القالب الرسمي ثم يُصدر، وهو ما ينشئ مرجع التحقق الخاص به. الخطوة التالية هي توقيع YCG.',
          cta: 'إنشاء الخطاب',
        },
        signYcg: {
          title: 'تحديد هذا الخطاب كموقّع من YCG؟',
          description:
            'يُوضع ختم YCG الرسمي على الخطاب اعتبارًا من هذه اللحظة. وهو ختم وتوقيع ممسوحان ضوئيًا، لا توقيع رقمي. الخطوة التالية هي إرساله إلى الطالب.',
          cta: 'تحديده كموقّع',
        },
        markSent: {
          title: 'تحديد هذا الخطاب كمُرسل إلى الطالب؟',
          description:
            'يسجّل هذا أن الخطاب الموقّع غادر YCG، أيًّا كانت طريقة التسليم. ولا يُرسل بريدًا إلكترونيًا: لا يوجد مزوّد بريد مُعدّ. تنتظر الحالة بعد ذلك توقيع الطالب.',
          cta: 'تحديده كمُرسل',
        },
        recordSignature: {
          title: 'تسجيل توقيع الطالب؟',
          description:
            'أرفق الخطاب الذي أعاده الطالب. المستند مطلوب: توقيع بلا مستند خلفه لا يمكن التحقق منه لاحقًا.',
          cta: 'تسجيل التوقيع',
        },
        confirm: {
          title: 'تأكيد هذا القبول؟',
          description: 'كلا التوقيعين محفوظان. التأكيد يسجّل القبول ويفتح مرحلة تجهيز السفر.',
          cta: 'تأكيد القبول',
        },
      },
      uploadLabel: 'خطاب القبول الموقّع',
      uploadHelp: 'ملف PDF أو صورة، حتى {max} ميغابايت.',
      uploadStorageNotice:
        'تخزين المستندات غير متصل في هذه البيئة. يُسجَّل اسم الملف ونوعه؛ أما الملف نفسه فلا يُحفظ. وصل التخزين يحفظه ويتيح تنزيله هنا.',
    },
    travel: {
      notYet: 'يبدأ السفر بمجرد تأكيد القبول.',
      pending: 'قيد الانتظار',
      complete: 'وصل الطالب. اكتملت الحالة.',
      step: { preparation: 'تجهيز السفر', departed: 'غادر', arrived: 'وصل' },
      action: {
        start_preparation: 'بدء تجهيز السفر',
        depart: 'تحديده كمغادر',
        arrive: 'تحديده كواصل',
      },
      confirm: {
        start_preparation: {
          title: 'بدء تجهيز السفر؟',
          description:
            'يفتح هذا مرحلة الترتيبات اللوجستية لقبول مؤكَّد — التأشيرة والتذاكر وترتيبات الوصول.',
          cta: 'بدء التجهيز',
        },
        depart: {
          title: 'تحديد الطالب كمغادر؟',
          description: 'سجّل هذا بعد أن يكون الطالب قد سافر فعلًا. تنتظر الحالة بعد ذلك الوصول.',
          cta: 'تحديده كمغادر',
        },
        arrive: {
          title: 'تحديد الطالب كواصل؟',
          description: 'ينهي هذا الحالة. لا شيء يتبع الوصول.',
          cta: 'تحديده كواصل',
        },
      },
    },
    caseSection: { letterAndSignatures: 'الخطاب والتوقيعات', travel: 'السفر' },
    caseAction: { sendLetterToStudent: 'وقّع YCG الخطاب. أرسله إلى الطالب.' },
    caseActionCta: { sendLetterToStudent: 'فتح الخطاب' },
    caseActions: {
      dossierDescription:
        'أرشيف واحد يضم سجل الطالب والطلب وجميع المستندات المحفوظة وخطاب القبول، بترتيب ثابت.',
      dossierDownload: 'تنزيل الأرشيف',
      dossierUnavailable:
        'تعذّر إنتاج الأرشيف. مستند واحد على الأقل لا يوجد ملف خلفه — تخزين المستندات غير متصل في هذه البيئة. لا يُنتج ملف جزئي، لأن ملفًا يبدو مكتملًا وهو ليس كذلك أسوأ من عدم وجود ملف.',
    },
    errors: {
      alreadySigned: 'هذا التوقيع مسجّل بالفعل.',
      alreadySent: 'هذا الخطاب محدَّد بالفعل كمُرسل.',
      alreadyConfirmed: 'هذا القبول مؤكَّد بالفعل.',
      notSignedByYcg: 'يجب أن يوقّع YCG الخطاب أولًا.',
      notSignedByStudent: 'لم يوقّع الطالب الخطاب بعد.',
      notSentToStudent: 'لم يُرسل الخطاب إلى الطالب بعد.',
      signedLetterMissing: 'أرفق الخطاب الذي أعاده الطالب.',
      unsupportedFileType: 'استخدم ملف PDF أو صورة، ضمن الحد المسموح للحجم.',
      storageUnavailable: 'تخزين المستندات غير متصل، فلا يمكن حفظ الملف ولا قراءته.',
    },
  },

  ru: {
    letterWorkflow: {
      readyToGenerate: 'Зачисление одобрено. Сформируйте письмо о зачислении, чтобы продолжить.',
      notVerifiable: 'Не проверяется',
      pending: 'Ожидается',
      signatures: 'Подписи',
      ycg: 'YCG',
      student: 'Студент',
      signed: 'Подписано',
      notSigned: 'Ещё не подписано',
      bothSigned: 'Обе подписи в деле. Зачисление можно подтвердить.',
      sealCaption:
        'Официальная печать YCG, поставленная потому, что YCG подписал это письмо. Отсканированные печать и подпись — не цифровая подпись.',
      returnedDocument: 'Возвращённый документ',
      openSigned: 'Открыть подписанное письмо',
      signedUnavailable:
        'Подписанное письмо зафиксировано, но файл нельзя открыть здесь. Хранилище документов не подключено в этой среде, поэтому за записью ничего нет.',
      openWorkspace: 'Открыть рабочую область письма',
      step: {
        generated: 'Письмо сформировано',
        ycgSigned: 'Подписано YCG',
        sentToStudent: 'Отправлено студенту',
        studentSigned: 'Подписано студентом',
      },
      action: {
        generate: 'Сформировать письмо о зачислении',
        signYcg: 'Отметить как подписанное YCG',
        markSent: 'Отметить как отправленное студенту',
        recordSignature: 'Зафиксировать подпись студента',
        confirm: 'Подтвердить зачисление',
      },
      confirm: {
        generate: {
          title: 'Сформировать письмо о зачислении?',
          description:
            'Письмо готовится по официальному шаблону и выпускается, что создаёт его проверочную ссылку. Следующий шаг — подпись YCG.',
          cta: 'Сформировать письмо',
        },
        signYcg: {
          title: 'Отметить это письмо как подписанное YCG?',
          description:
            'С этого момента на письмо наносится официальная печать YCG. Это отсканированные печать и подпись, а не цифровая подпись. Следующий шаг — отправка письма студенту.',
          cta: 'Отметить как подписанное',
        },
        markSent: {
          title: 'Отметить это письмо как отправленное студенту?',
          description:
            'Это фиксирует, что подписанное письмо покинуло YCG, каким бы способом оно ни было передано. Письмо по электронной почте не отправляется: почтовый провайдер не настроен. Дальше дело ждёт подписи студента.',
          cta: 'Отметить как отправленное',
        },
        recordSignature: {
          title: 'Зафиксировать подпись студента?',
          description:
            'Приложите письмо, которое вернул студент. Документ обязателен: подпись, за которой ничего нет, потом не проверить.',
          cta: 'Зафиксировать подпись',
        },
        confirm: {
          title: 'Подтвердить это зачисление?',
          description:
            'Обе подписи в деле. Подтверждение фиксирует зачисление и открывает подготовку к поездке.',
          cta: 'Подтвердить зачисление',
        },
      },
      uploadLabel: 'Подписанное письмо о зачислении',
      uploadHelp: 'PDF или изображение, до {max} МБ.',
      uploadStorageNotice:
        'Хранилище документов не подключено в этой среде. Имя и тип файла фиксируются; сам файл не сохраняется. Подключение хранилища сохранит его и сделает доступным для скачивания здесь.',
    },
    travel: {
      notYet: 'Поездка открывается после подтверждения зачисления.',
      pending: 'Ожидается',
      complete: 'Студент прибыл. Дело завершено.',
      step: { preparation: 'Подготовка к поездке', departed: 'Выехал', arrived: 'Прибыл' },
      action: {
        start_preparation: 'Начать подготовку к поездке',
        depart: 'Отметить выезд',
        arrive: 'Отметить прибытие',
      },
      confirm: {
        start_preparation: {
          title: 'Начать подготовку к поездке?',
          description:
            'Это открывает организационный этап подтверждённого зачисления — виза, билеты и встреча по прибытии.',
          cta: 'Начать подготовку',
        },
        depart: {
          title: 'Отметить выезд студента?',
          description: 'Фиксируйте это после того, как студент действительно выехал. Дальше дело ждёт прибытия.',
          cta: 'Отметить выезд',
        },
        arrive: {
          title: 'Отметить прибытие студента?',
          description: 'Это завершает дело. После прибытия ничего не следует.',
          cta: 'Отметить прибытие',
        },
      },
    },
    caseSection: { letterAndSignatures: 'Письмо и подписи', travel: 'Поездка' },
    caseAction: { sendLetterToStudent: 'Письмо подписано YCG. Отправьте его студенту.' },
    caseActionCta: { sendLetterToStudent: 'Открыть письмо' },
    caseActions: {
      dossierDescription:
        'Один архив с карточкой студента, заявкой, всеми документами в деле и письмом о зачислении, в фиксированном порядке.',
      dossierDownload: 'Скачать архив',
      dossierUnavailable:
        'Архив не удалось собрать. Как минимум за одним документом нет файла — хранилище документов не подключено в этой среде. Частичное дело не собирается: дело, которое выглядит полным, но таковым не является, хуже, чем его отсутствие.',
    },
    errors: {
      alreadySigned: 'Эта подпись уже зафиксирована.',
      alreadySent: 'Это письмо уже отмечено как отправленное.',
      alreadyConfirmed: 'Это зачисление уже подтверждено.',
      notSignedByYcg: 'Сначала письмо должен подписать YCG.',
      notSignedByStudent: 'Студент ещё не подписал письмо.',
      notSentToStudent: 'Письмо ещё не отправлено студенту.',
      signedLetterMissing: 'Приложите письмо, которое вернул студент.',
      unsupportedFileType: 'Используйте PDF или изображение в пределах ограничения по размеру.',
      storageUnavailable: 'Хранилище документов не подключено, файл нельзя сохранить или прочитать.',
    },
  },
};

for (const [locale, block] of Object.entries(BLOCKS)) {
  const path = `messages/${locale}.json`;
  const messages = JSON.parse(readFileSync(path, 'utf8'));
  const crm = messages.crm;

  Object.assign(crm.caseSection, block.caseSection);
  Object.assign(crm.caseActions, block.caseActions);
  Object.assign(crm.errors, block.errors);
  Object.assign(crm.caseAction, block.caseAction);
  Object.assign(crm.caseAction.cta, block.caseActionCta);

  // Placed beside the sections they belong to rather than at the end.
  const rebuilt = {};
  for (const [key, value] of Object.entries(crm)) {
    rebuilt[key] = value;
    if (key === 'letterStatus') rebuilt.letterWorkflow = block.letterWorkflow;
    if (key === 'caseSection') rebuilt.travel = block.travel;
  }
  messages.crm = rebuilt;

  writeFileSync(path, `${JSON.stringify(messages, null, 2)}\n`);
  console.log(`updated ${path}`);
}
