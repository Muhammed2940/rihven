// Hazır e-posta şablonları (panel > E-posta gönder). Yer tutucular: {ad} alıcının adı, {firma} firma adı.
// Köşeli parantezli bölümler ([tarih], [özellik] gibi) gönderenin doldurması içindir; doldurulmadan gönderilirse panel uyarır.
// Metin değişince uygulamadaki dil ve marka (Rıhven) korunmalı.
import type { LeadTur } from './tipler';

export type SablonGrup = 'Başvuru ve talep' | 'Demo' | 'Uygulama duyuruları' | 'Hesap' | 'Destek' | 'Genel';
export type Sablon = {
  id: string;
  ad: string;
  grup: SablonGrup;
  /** Bu başvuru türlerinde önerilir (listede üstte, ilk seçili). */
  onerilen?: LeadTur[];
  tr: [konu: string, govde: string];
  en: [konu: string, govde: string];
};

const IMZA_TR = '\n\nSaygılarımızla,\nRıhven ekibi';
const IMZA_EN = '\n\nKind regards,\nThe Rıhven team';
const tr = (konu: string, govde: string): [string, string] => [konu, `Merhaba {ad},\n\n${govde}${IMZA_TR}`];
const en = (konu: string, govde: string): [string, string] => [konu, `Hello {ad},\n\n${govde}${IMZA_EN}`];

export const SABLONLAR: Sablon[] = [
  // ---------------------------------------------------------------- başvuru ve talep
  {
    id: 'talep-alindi', ad: 'Talebiniz alındı', grup: 'Başvuru ve talep', onerilen: ['destek', 'full_umre'],
    tr: tr('Talebiniz alındı', 'Talebiniz elimize ulaştı, ilginiz için teşekkür ederiz. Ekibimiz en kısa sürede inceleyip size dönüş yapacak.'),
    en: en('We have received your request', 'Your request has reached us, thank you for your interest. Our team will review it and get back to you as soon as possible.'),
  },
  {
    id: 'talep-inceleniyor', ad: 'Talebiniz inceleniyor', grup: 'Başvuru ve talep',
    tr: tr('Talebiniz inceleniyor', 'Talebiniz şu anda ekibimiz tarafından inceleniyor. İnceleme tamamlanınca sonucu size bu adresten bildireceğiz. Bu süreçte ek bir işlem yapmanıza gerek yok.'),
    en: en('Your request is under review', 'Your request is currently being reviewed by our team. We will let you know the outcome at this address once the review is complete. No action is needed from you in the meantime.'),
  },
  {
    id: 'ek-bilgi', ad: 'Ek bilgi / belge gerekli', grup: 'Başvuru ve talep',
    tr: tr('Talebiniz için ek bilgi gerekiyor', 'Talebinizi tamamlayabilmemiz için şu bilgilere ihtiyacımız var:\n\n- [istenen bilgi ya da belge]\n\nBu e-postaya yanıt vererek iletebilirsiniz.'),
    en: en('Additional information needed for your request', 'To complete your request we need the following:\n\n- [requested information or document]\n\nYou can simply reply to this email.'),
  },
  {
    id: 'talep-tamamlandi', ad: 'Talebiniz tamamlandı', grup: 'Başvuru ve talep',
    tr: tr('Talebiniz tamamlandı', 'Talebiniz sonuçlandı ve işleminiz tamamlandı. Başka bir konuda yardımcı olabileceğimiz bir şey olursa bize her zaman yazabilirsiniz.'),
    en: en('Your request is complete', 'Your request has been processed and completed. If there is anything else we can help with, feel free to write to us at any time.'),
  },
  {
    id: 'basvuru-olumsuz', ad: 'Başvuru olumsuz (nazik ret)', grup: 'Başvuru ve talep',
    tr: tr('Başvurunuz hakkında', 'Başvurunuz için teşekkür ederiz. Değerlendirmemiz sonucunda şu an için başvurunuzu kabul edemiyoruz. İleride koşullar değişirse yeniden başvurmanızdan memnuniyet duyarız.'),
    en: en('About your application', 'Thank you for your application. After careful review we are unable to accept it at this time. We would be glad to hear from you again should circumstances change.'),
  },
  {
    id: 'esnaf-alindi', ad: 'Esnaf başvurusu alındı', grup: 'Başvuru ve talep', onerilen: ['esnaf'],
    tr: tr('Esnaf başvurunuz alındı', '{firma} için yaptığınız anlaşmalı esnaf başvurusu elimize ulaştı. Ekibimiz başvurunuzu inceleyip kısa süre içinde sizinle iletişime geçecek.'),
    en: en('We have received your merchant application', 'We have received your partner merchant application for {firma}. Our team will review it and get back to you shortly.'),
  },
  {
    id: 'esnaf-onay', ad: 'Esnaf başvurusu onaylandı', grup: 'Başvuru ve talep', onerilen: ['esnaf'],
    tr: tr('Esnaf başvurunuz onaylandı', '{firma} için yaptığınız başvuru onaylandı. Dükkan kodunuz ve giriş bilgileriniz ayrıca iletilecek. Rıhven ailesine hoş geldiniz.'),
    en: en('Your merchant application is approved', 'Your application for {firma} has been approved. Your shop code and sign-in details will be sent separately. Welcome to Rıhven.'),
  },
  {
    id: 'rehber-alindi', ad: 'Rehber başvurusu alındı', grup: 'Başvuru ve talep', onerilen: ['rehber'],
    tr: tr('Rehber başvurunuz alındı', 'Rehberlik başvurunuz ve belgeniz elimize ulaştı. İnceleme tamamlanınca sizinle iletişime geçeceğiz.'),
    en: en('We have received your guide application', 'We have received your guide application and document. We will contact you once the review is complete.'),
  },
  {
    id: 'full-umre', ad: 'Full Umre: ön görüşme', grup: 'Başvuru ve talep', onerilen: ['full_umre'],
    tr: tr('Full Umre Paketi başvurunuz', 'Full Umre Paketi başvurunuz için teşekkür ederiz. Tarih, kişi sayısı ve konaklama tercihlerinizi netleştirmek için sizi telefonla arayacağız. Dilerseniz bu e-postaya uygun olduğunuz saatleri yazabilirsiniz.'),
    en: en('Your Full Umrah Package application', 'Thank you for applying for the Full Umrah Package. We will call you to confirm dates, number of travellers and accommodation preferences. You may also reply with times that suit you.'),
  },

  // ---------------------------------------------------------------- demo
  {
    id: 'demo-tesekkur', ad: 'Demo talebi: teşekkür ve randevu', grup: 'Demo', onerilen: ['acente'],
    tr: tr('Rıhven demo talebiniz', '{firma} adına ilettiğiniz demo talebi için teşekkür ederiz. Acente panelimizi size canlı olarak göstermek isteriz. Size uygun bir gün ve saati bu e-postaya yanıt vererek bildirebilir misiniz?'),
    en: en('Your Rıhven demo request', 'Thank you for your demo request on behalf of {firma}. We would love to show you our agency panel live. Could you reply with a day and time that suits you?'),
  },
  {
    id: 'demo-randevu', ad: 'Demo randevusu onayı', grup: 'Demo', onerilen: ['acente'],
    tr: tr('Demo randevunuz onaylandı', 'Demo görüşmeniz [tarih ve saat] için planlandı. Görüşmede kafile yönetimi, hacı takibi ve telsiz özelliklerini birlikte inceleyeceğiz. Bağlantı ya da adres bilgisi: [bağlantı/adres]\n\nSaati değiştirmeniz gerekirse bu e-postaya yanıt vermeniz yeterli.'),
    en: en('Your demo appointment is confirmed', 'Your demo is scheduled for [date and time]. We will walk through group management, pilgrim tracking and the walkie-talkie features together. Link or address: [link/address]\n\nIf you need to reschedule, just reply to this email.'),
  },
  {
    id: 'demo-hesap', ad: 'Demo hesabınız hazır', grup: 'Demo', onerilen: ['acente'],
    tr: tr('Rıhven demo hesabınız hazır', '{firma} için demo hesabınız açıldı. Giriş bilgileriniz ayrı bir iletiyle paylaşılacak. Demo süresince tüm özellikleri gönül rahatlığıyla deneyebilirsiniz; aklınıza takılan her soruda yanınızdayız.'),
    en: en('Your Rıhven demo account is ready', 'Your demo account for {firma} has been created. Your sign-in details will be shared in a separate message. Feel free to try every feature during the demo; we are here for any question you may have.'),
  },
  {
    id: 'demo-sonrasi', ad: 'Demo sonrası teşekkür ve teklif', grup: 'Demo', onerilen: ['acente'],
    tr: tr('Görüşmemiz için teşekkürler', 'Demo görüşmemiz için zaman ayırdığınız için teşekkür ederiz. {firma} için hazırladığımız teklif ve paket ayrıntılarını ekte / aşağıda bulabilirsiniz:\n\n[teklif özeti]\n\nSorularınız için bu e-postaya yanıt verebilirsiniz.'),
    en: en('Thank you for the meeting', 'Thank you for taking the time for our demo. Please find the offer and package details we prepared for {firma} below:\n\n[offer summary]\n\nFeel free to reply to this email with any questions.'),
  },

  // ---------------------------------------------------------------- uygulama duyuruları
  {
    id: 'bakim-planli', ad: 'Uygulama bakımda (planlı)', grup: 'Uygulama duyuruları',
    tr: tr('Planlı bakım duyurusu', 'Hizmet kalitemizi artırmak için [tarih ve saat] arasında planlı bakım çalışması yapılacaktır. Bu süre içinde uygulamanın bazı bölümlerine geçici olarak erişilemeyebilir. Anlayışınız için teşekkür ederiz.'),
    en: en('Scheduled maintenance notice', 'To improve our service, scheduled maintenance will take place between [date and time]. Some parts of the app may be temporarily unavailable during this time. Thank you for your understanding.'),
  },
  {
    id: 'bakim-suruyor', ad: 'Uygulama şu an bakımda', grup: 'Uygulama duyuruları',
    tr: tr('Uygulamamız kısa süreliğine bakımda', 'Uygulamamızda şu anda bakım çalışması yapılıyor ve bazı özellikler geçici olarak kullanılamıyor. Ekibimiz çalışmayı en kısa sürede tamamlayacak; hizmet yeniden açıldığında size haber vereceğiz.'),
    en: en('Our app is briefly under maintenance', 'Maintenance is currently in progress and some features are temporarily unavailable. Our team will complete the work as soon as possible and we will let you know once service is restored.'),
  },
  {
    id: 'bakim-bitti', ad: 'Bakım tamamlandı', grup: 'Uygulama duyuruları',
    tr: tr('Bakım çalışması tamamlandı', 'Bakım çalışmamız tamamlandı ve uygulama yeniden tüm özellikleriyle kullanıma açıldı. Bir sorunla karşılaşırsanız uygulamayı güncelleyip yeniden açmanızı, sorun sürerse bize yazmanızı rica ederiz.'),
    en: en('Maintenance complete', 'Our maintenance work is complete and the app is fully available again. If you run into any issue, please update and reopen the app, and write to us if the problem persists.'),
  },
  {
    id: 'guncelleme', ad: 'Yeni güncelleme yayınlandı', grup: 'Uygulama duyuruları',
    tr: tr('Rıhven\'in yeni sürümü yayında', 'Rıhven\'in yeni sürümü yayınlandı. Bu sürümde:\n\n- [yenilik 1]\n- [yenilik 2]\n\nEn iyi deneyim için uygulamayı App Store ya da Google Play üzerinden güncellemenizi öneririz.'),
    en: en('A new version of Rıhven is out', 'A new version of Rıhven has been released. In this version:\n\n- [change 1]\n- [change 2]\n\nFor the best experience we recommend updating the app from the App Store or Google Play.'),
  },
  {
    id: 'yeni-ozellik', ad: 'Yeni özellik duyurusu', grup: 'Uygulama duyuruları',
    tr: tr('Yeni özellik: [özellik adı]', 'Size güzel bir haberimiz var: Rıhven\'e [özellik adı] eklendi. [Özelliğin kısa açıklaması]\n\nUygulamanızı güncelleyerek hemen kullanmaya başlayabilirsiniz.'),
    en: en('New feature: [feature name]', 'We have good news: [feature name] is now available in Rıhven. [Short description of the feature]\n\nUpdate your app to start using it right away.'),
  },

  // ---------------------------------------------------------------- hesap
  {
    id: 'hesap-acildi', ad: 'Hesabınız oluşturuldu', grup: 'Hesap',
    tr: tr('Rıhven hesabınız oluşturuldu', 'Rıhven hesabınız oluşturuldu. Kullanıcı ID ve şifreniz güvenliğiniz için ayrı bir iletiyle paylaşılacak. İlk girişten sonra şifrenizi değiştirmenizi öneririz.'),
    en: en('Your Rıhven account has been created', 'Your Rıhven account has been created. For your security, your user ID and password will be shared in a separate message. We recommend changing your password after your first sign-in.'),
  },
  {
    id: 'paket-aktif', ad: 'Paketiniz etkinleştirildi', grup: 'Hesap',
    tr: tr('Paketiniz etkinleştirildi', 'Hesabınızdaki paket etkinleştirildi. Uygulamayı kapatıp yeniden açtığınızda tüm paket özellikleri kullanımınıza açılacak. Hayırlı yolculuklar dileriz.'),
    en: en('Your package has been activated', 'The package on your account has been activated. Close and reopen the app to unlock all package features. We wish you a blessed journey.'),
  },
  {
    id: 'hesap-silindi', ad: 'Hesap silme tamamlandı', grup: 'Hesap', onerilen: ['silme'],
    tr: tr('Hesap silme talebiniz tamamlandı', 'Hesap silme talebiniz işleme alındı ve hesabınıza bağlı kişisel veriler silindi. Yasal saklama yükümlülüğü olan kayıtlar yasal süre sonunda silinecektir.'),
    en: en('Your account deletion request is complete', 'Your account deletion request has been processed and the personal data linked to your account has been deleted. Records we are legally required to keep will be deleted at the end of the statutory period.'),
  },

  // ---------------------------------------------------------------- destek
  {
    id: 'destek-yanit', ad: 'Destek: yanıt', grup: 'Destek', onerilen: ['destek'],
    tr: tr('Destek talebiniz hakkında', 'Bize yazdığınız için teşekkür ederiz.\n\n[yanıtınız]'),
    en: en('About your support request', 'Thank you for contacting us.\n\n[your reply]'),
  },
  {
    id: 'sorun-cozuldu', ad: 'Sorununuz çözüldü', grup: 'Destek', onerilen: ['destek'],
    tr: tr('Bildirdiğiniz sorun çözüldü', 'Bildirdiğiniz sorun ekibimiz tarafından giderildi. Uygulamayı yeniden açarak kontrol edebilirsiniz. Sorun devam ederse bu e-postaya yanıt vermeniz yeterli.'),
    en: en('The issue you reported is resolved', 'The issue you reported has been fixed by our team. Please reopen the app to check. If it persists, simply reply to this email.'),
  },
  {
    id: 'ulasamadik', ad: 'Size ulaşamadık', grup: 'Destek',
    tr: tr('Size ulaşmaya çalıştık', 'Talebinizle ilgili sizi telefonla aramaya çalıştık ancak ulaşamadık. Size uygun bir saati ya da güncel telefon numaranızı bu e-postaya yanıt vererek iletebilir misiniz?'),
    en: en('We tried to reach you', 'We tried to call you about your request but could not get through. Could you reply with a time that suits you or an up-to-date phone number?'),
  },
  {
    id: 'geri-bildirim', ad: 'Geri bildiriminiz için teşekkürler', grup: 'Destek',
    tr: tr('Geri bildiriminiz için teşekkürler', 'Paylaştığınız geri bildirim için çok teşekkür ederiz. Görüşleriniz Rıhven\'i geliştirirken yol gösterici oluyor; önerinizi ekibimizle paylaştık.'),
    en: en('Thank you for your feedback', 'Thank you very much for your feedback. Your thoughts guide us as we improve Rıhven, and we have shared your suggestion with our team.'),
  },

  // ---------------------------------------------------------------- genel
  {
    id: 'bayram', ad: 'Bayram / özel gün tebriği', grup: 'Genel',
    tr: tr('[Bayram adı] kutlu olsun', '[Bayram adı] münasebetiyle sizi ve sevdiklerinizi en içten dileklerimizle tebrik ederiz. Dualarınızın kabul olmasını dileriz.'),
    en: en('[Occasion] greetings', 'On the occasion of [occasion], we send our warmest wishes to you and your loved ones. May your prayers be accepted.'),
  },
  { id: 'bos', ad: 'Boş (kendim yazacağım)', grup: 'Genel', tr: ['', 'Merhaba {ad},\n\n' + IMZA_TR.trim()], en: ['', 'Hello {ad},\n\n' + IMZA_EN.trim()] },
];

export const SABLON_GRUPLARI: SablonGrup[] = ['Başvuru ve talep', 'Demo', 'Uygulama duyuruları', 'Hesap', 'Destek', 'Genel'];

/** Doldurulmamış köşeli parantezli alanlar ([tarih] gibi). */
export const bosAlanlar = (s: string) => [...new Set(s.match(/\[[^\]\n]{1,60}\]/g) ?? [])];
