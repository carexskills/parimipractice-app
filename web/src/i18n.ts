// EN / ES strings (US healthcare reality). Keys missing in ES fall back to EN.
export type Lang = 'en' | 'es' | 'ar';
const EN: Record<string, string> = {
  'app.tag': 'Care network portal', 'nav.home': 'Home', 'nav.find': 'Find care', 'nav.appointments': 'Appointments', 'nav.messages': 'Messages', 'nav.labs': 'Test results',
  'nav.meds': 'Medications', 'nav.insurance': 'Insurance', 'nav.billing': 'Billing', 'nav.settings': 'Settings', 'nav.schedule': "Today's schedule", 'nav.patients': 'Patient list',
  'nav.overview': 'Operations overview', 'nav.locations': 'Locations & providers', 'nav.users': 'Users & roles', 'nav.audit': 'Audit log', 'nav.flags': 'Feature flags', 'nav.challenges': 'Challenge map',
  'nav.sec.care': 'My care', 'nav.sec.account': 'Account', 'nav.sec.clinical': 'Clinical', 'nav.sec.ops': 'Operations', 'nav.sec.training': 'Training',
  'login.title': 'Sign in to ParimiPractice', 'login.sub': 'Patients, clinicians and staff use one secure sign-in.', 'login.email': 'Email address', 'login.password': 'Password', 'login.submit': 'Sign in',
  'login.signup': 'New patient? Create an account', 'login.demo': 'Demo accounts (fictional)', 'otp.title': 'Verify it’s you', 'otp.sub': 'We sent a 6-digit code to', 'otp.verify': 'Verify and continue',
  'otp.resend': 'Resend code', 'otp.inbox': 'Test inbox', 'otp.waiting': 'Waiting for email…', 'common.search': 'Search', 'common.retry': 'Retry', 'common.save': 'Save', 'common.cancel': 'Cancel',
  'common.signout': 'Sign out', 'common.loading': 'Loading…', 'common.export': 'Export CSV', 'common.book': 'Book', 'common.confirm': 'Confirm', 'common.close': 'Close',
  'home.hello': 'Good to see you', 'home.next': 'Your next appointment', 'find.title': 'Find a doctor or location', 'find.virtual': 'Video visits only', 'appt.upcoming': 'Upcoming', 'appt.past': 'Past',
  'appt.join': 'Join waiting room', 'appt.reschedule': 'Reschedule', 'appt.cancel': 'Cancel visit', 'appt.summary': 'Visit summary', 'msg.send': 'Send', 'msg.placeholder': 'Write a message to your care team…',
  'labs.title': 'Lab results', 'meds.refill': 'Request refill', 'ins.title': 'Insurance card', 'bill.pay': 'Pay now', 'sched.title': "Today's schedule", 'pat.title': 'Patients', 'chart.notes': 'Clinical notes',
  'chart.rx': 'e-Prescribe', 'chart.laborders': 'Lab orders', 'chart.referrals': 'Referrals', 'chart.overview': 'Overview', 'chaos.label': 'Chaos mode', 'footer.disclaimer': 'ParimiPractice is a fictional training application. Not a real medical service.',
  'role.patient': 'Patient', 'role.doctor': 'Doctor', 'role.nurse': 'Nurse', 'role.frontdesk': 'Front desk', 'role.admin': 'Admin', 'role.auditor': 'Auditor', 'nav.accesslog': 'Access log', 'nav.laborders': 'Lab orders',
};
const ES: Record<string, string> = {
  'app.tag': 'Portal de la red de atención', 'nav.home': 'Inicio', 'nav.find': 'Buscar atención', 'nav.appointments': 'Citas', 'nav.messages': 'Mensajes', 'nav.labs': 'Resultados',
  'nav.meds': 'Medicamentos', 'nav.insurance': 'Seguro', 'nav.billing': 'Facturación', 'nav.settings': 'Configuración', 'nav.schedule': 'Agenda de hoy', 'nav.patients': 'Lista de pacientes',
  'nav.overview': 'Resumen de operaciones', 'nav.locations': 'Sedes y proveedores', 'nav.users': 'Usuarios y roles', 'nav.audit': 'Registro de auditoría', 'nav.flags': 'Funciones', 'nav.challenges': 'Mapa de retos',
  'nav.sec.care': 'Mi atención', 'nav.sec.account': 'Cuenta', 'nav.sec.clinical': 'Clínico', 'nav.sec.ops': 'Operaciones', 'nav.sec.training': 'Formación',
  'login.title': 'Inicia sesión en ParimiPractice', 'login.sub': 'Pacientes, clínicos y personal usan un solo acceso seguro.', 'login.email': 'Correo electrónico', 'login.password': 'Contraseña', 'login.submit': 'Iniciar sesión',
  'login.signup': '¿Paciente nuevo? Crea una cuenta', 'login.demo': 'Cuentas de demostración (ficticias)', 'otp.title': 'Verifica tu identidad', 'otp.sub': 'Enviamos un código de 6 dígitos a', 'otp.verify': 'Verificar y continuar',
  'otp.resend': 'Reenviar código', 'otp.inbox': 'Bandeja de prueba', 'otp.waiting': 'Esperando el correo…', 'common.search': 'Buscar', 'common.retry': 'Reintentar', 'common.save': 'Guardar', 'common.cancel': 'Cancelar',
  'common.signout': 'Cerrar sesión', 'common.loading': 'Cargando…', 'common.export': 'Exportar CSV', 'common.book': 'Reservar', 'common.confirm': 'Confirmar', 'common.close': 'Cerrar',
  'home.hello': 'Qué gusto verte', 'home.next': 'Tu próxima cita', 'find.title': 'Busca un médico o una sede', 'find.virtual': 'Solo videoconsultas', 'appt.upcoming': 'Próximas', 'appt.past': 'Anteriores',
  'appt.join': 'Entrar a la sala de espera', 'appt.reschedule': 'Reprogramar', 'appt.cancel': 'Cancelar cita', 'appt.summary': 'Resumen de la visita', 'msg.send': 'Enviar', 'msg.placeholder': 'Escribe un mensaje a tu equipo de atención…',
  'labs.title': 'Resultados de laboratorio', 'meds.refill': 'Pedir resurtido', 'ins.title': 'Tarjeta del seguro', 'bill.pay': 'Pagar ahora', 'sched.title': 'Agenda de hoy', 'pat.title': 'Pacientes', 'chart.notes': 'Notas clínicas',
  'chart.rx': 'Receta electrónica', 'chart.laborders': 'Órdenes de laboratorio', 'chart.referrals': 'Referencias', 'chart.overview': 'Resumen', 'chaos.label': 'Modo caos', 'footer.disclaimer': 'ParimiPractice es una aplicación ficticia de formación. No es un servicio médico real.',
  'role.patient': 'Paciente', 'role.doctor': 'Médico', 'role.nurse': 'Enfermería', 'role.frontdesk': 'Recepción', 'role.admin': 'Administración', 'role.auditor': 'Auditoría', 'nav.accesslog': 'Registro de acceso', 'nav.laborders': 'Órdenes de laboratorio',
};

// Section 9: Arabic (right-to-left) for the i18n/RTL lesson. Partial on purpose: missing keys fall back to English (real-world text expansion/mixing).
const AR: Record<string, string> = {
  'app.tag': 'بوابة شبكة الرعاية', 'nav.home': 'الرئيسية', 'nav.find': 'ابحث عن رعاية', 'nav.appointments': 'المواعيد', 'nav.messages': 'الرسائل', 'nav.labs': 'نتائج الفحوصات',
  'nav.meds': 'الأدوية', 'nav.insurance': 'التأمين', 'nav.billing': 'الفواتير', 'nav.settings': 'الإعدادات', 'nav.schedule': 'جدول اليوم', 'nav.patients': 'قائمة المرضى',
  'nav.overview': 'نظرة عامة على العمليات', 'nav.locations': 'المواقع ومقدمو الرعاية', 'nav.users': 'المستخدمون والأدوار', 'nav.audit': 'سجل التدقيق', 'nav.flags': 'مفاتيح الميزات',
  'nav.sec.care': 'رعايتي', 'nav.sec.account': 'الحساب', 'nav.sec.clinical': 'سريري', 'nav.sec.ops': 'العمليات', 'nav.sec.training': 'تدريب', 'nav.accesslog': 'سجل الوصول', 'nav.laborders': 'طلبات المختبر',
  'login.title': 'تسجيل الدخول إلى ParimiPractice', 'login.sub': 'يستخدم المرضى والأطباء والموظفون تسجيل دخول آمنًا واحدًا.', 'login.email': 'البريد الإلكتروني', 'login.password': 'كلمة المرور', 'login.submit': 'تسجيل الدخول',
  'otp.title': 'تحقق من هويتك', 'otp.verify': 'تحقق وتابع', 'otp.resend': 'إعادة إرسال الرمز', 'common.search': 'بحث', 'common.retry': 'إعادة المحاولة', 'common.save': 'حفظ', 'common.cancel': 'إلغاء', 'common.signout': 'تسجيل الخروج',
  'role.patient': 'مريض', 'role.doctor': 'طبيب', 'role.nurse': 'تمريض', 'role.frontdesk': 'الاستقبال', 'role.admin': 'الإدارة', 'role.auditor': 'مدقق',
  'footer.disclaimer': 'ParimiPractice تطبيق تدريبي خيالي. ليس خدمة طبية حقيقية.',
};
// Language: ?lang=en|es|ar (saved) > saved choice > browser locale (es-*, ar-*; Playwright's `locale` option) > English.
const urlLang = new URLSearchParams(location.search).get('lang') as Lang | null;
if (urlLang === 'en' || urlLang === 'es' || urlLang === 'ar') localStorage.setItem('parimipractice.lang', urlLang);
const navLang = (navigator.language || 'en').toLowerCase(); const detected: Lang = navLang.startsWith('es') ? 'es' : navLang.startsWith('ar') ? 'ar' : 'en';
let lang: Lang = (localStorage.getItem('parimipractice.lang') as Lang) || detected;
const applyDir = () => { document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; };
export const getLang = () => lang;
export function setLang(l: Lang) { lang = l; localStorage.setItem('parimipractice.lang', l); applyDir(); }
export function t(key: string): string { return (lang === 'es' ? ES[key] : lang === 'ar' ? AR[key] : undefined) ?? EN[key] ?? key; }
/** Locale for Intl date/number formatting of the current language. */
export const intlLocale = () => (lang === 'es' ? 'es-US' : lang === 'ar' ? 'ar' : 'en-US');
applyDir();
