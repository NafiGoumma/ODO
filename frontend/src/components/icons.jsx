// Phosphor "duotone" simge seti. Ekranlar simgeyi adıyla ister: <Icon name="home" />.
// Yalnızca kullanılan simgeler tek tek içe aktarılır (paketin tamamı yüklenmez).
import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise';
import { ArrowRight } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { ArrowsLeftRight } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight';
import { Bell } from '@phosphor-icons/react/dist/csr/Bell';
import { Camera } from '@phosphor-icons/react/dist/csr/Camera';
import { Buildings } from '@phosphor-icons/react/dist/csr/Buildings';
import { CalendarCheck } from '@phosphor-icons/react/dist/csr/CalendarCheck';
import { CalendarDots } from '@phosphor-icons/react/dist/csr/CalendarDots';
import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown';
import { CaretRight } from '@phosphor-icons/react/dist/csr/CaretRight';
import { ChalkboardTeacher } from '@phosphor-icons/react/dist/csr/ChalkboardTeacher';
import { ChatsCircle } from '@phosphor-icons/react/dist/csr/ChatsCircle';
import { Check } from '@phosphor-icons/react/dist/csr/Check';
import { CheckCircle } from '@phosphor-icons/react/dist/csr/CheckCircle';
import { Checks } from '@phosphor-icons/react/dist/csr/Checks';
import { ClipboardText } from '@phosphor-icons/react/dist/csr/ClipboardText';
import { Clock } from '@phosphor-icons/react/dist/csr/Clock';
import { ClockCountdown } from '@phosphor-icons/react/dist/csr/ClockCountdown';
import { ClockCounterClockwise } from '@phosphor-icons/react/dist/csr/ClockCounterClockwise';
import { DownloadSimple } from '@phosphor-icons/react/dist/csr/DownloadSimple';
import { EnvelopeSimple } from '@phosphor-icons/react/dist/csr/EnvelopeSimple';
import { Eye } from '@phosphor-icons/react/dist/csr/Eye';
import { FilePdf } from '@phosphor-icons/react/dist/csr/FilePdf';
import { FileText } from '@phosphor-icons/react/dist/csr/FileText';
import { FileXls } from '@phosphor-icons/react/dist/csr/FileXls';
import { GraduationCap } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { HourglassMedium } from '@phosphor-icons/react/dist/csr/HourglassMedium';
import { House } from '@phosphor-icons/react/dist/csr/House';
import { Info } from '@phosphor-icons/react/dist/csr/Info';
import { List } from '@phosphor-icons/react/dist/csr/List';
import { LockKey } from '@phosphor-icons/react/dist/csr/LockKey';
import { LockSimple } from '@phosphor-icons/react/dist/csr/LockSimple';
import { MagnifyingGlass } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { Medal } from '@phosphor-icons/react/dist/csr/Medal';
import { PaperPlaneTilt } from '@phosphor-icons/react/dist/csr/PaperPlaneTilt';
import { PauseCircle } from '@phosphor-icons/react/dist/csr/PauseCircle';
import { PencilSimple } from '@phosphor-icons/react/dist/csr/PencilSimple';
import { Phone } from '@phosphor-icons/react/dist/csr/Phone';
import { Plus } from '@phosphor-icons/react/dist/csr/Plus';
import { Printer } from '@phosphor-icons/react/dist/csr/Printer';
import { ShieldCheck } from '@phosphor-icons/react/dist/csr/ShieldCheck';
import { SignOut } from '@phosphor-icons/react/dist/csr/SignOut';
import { Student } from '@phosphor-icons/react/dist/csr/Student';
import { Trash } from '@phosphor-icons/react/dist/csr/Trash';
import { Trophy } from '@phosphor-icons/react/dist/csr/Trophy';
import { User } from '@phosphor-icons/react/dist/csr/User';
import { UserCircle } from '@phosphor-icons/react/dist/csr/UserCircle';
import { UserSwitch } from '@phosphor-icons/react/dist/csr/UserSwitch';
import { UsersThree } from '@phosphor-icons/react/dist/csr/UsersThree';
import { WarningCircle } from '@phosphor-icons/react/dist/csr/WarningCircle';
import { X } from '@phosphor-icons/react/dist/csr/X';
import { XCircle } from '@phosphor-icons/react/dist/csr/XCircle';

const ICONS = {
  home: House, building: Buildings, users: UsersThree, award: Medal, user: User, bell: Bell, logout: SignOut,
  search: MagnifyingGlass, plus: Plus, check: Check, x: X, edit: PencilSimple, trash: Trash, menu: List,
  chevron: CaretRight, caretDown: CaretDown, arrowRight: ArrowRight, phone: Phone, mail: EnvelopeSimple, eye: Eye,
  send: PaperPlaneTilt, clock: Clock, calendar: CalendarDots, calendarCheck: CalendarCheck, alert: WarningCircle,
  shield: ShieldCheck, info: Info, link: ArrowsLeftRight, file: FileText, xls: FileXls, pdf: FilePdf, lock: LockKey,
  locked: LockSimple, trophy: Trophy, cap: GraduationCap, student: Student, userCheck: ChalkboardTeacher,
  userCircle: UserCircle, userSwitch: UserSwitch, chats: ChatsCircle, clipboard: ClipboardText, history: ClockCounterClockwise,
  undo: ArrowCounterClockwise, hourglass: HourglassMedium, pending: ClockCountdown, checkCircle: CheckCircle,
  xCircle: XCircle, pause: PauseCircle, checks: Checks, printer: Printer, download: DownloadSimple, camera: Camera,
};
// Yalnızca çizgiden oluşan işaretler iki tonlu çizilince kutu gibi görünür; bunlar kalın tek tondur
const GLYPHS = new Set(['plus', 'check', 'checks', 'x', 'menu', 'chevron', 'caretDown', 'arrowRight']);

export default function Icon({ name, size = 18, className = '', weight }) {
  const Shape = ICONS[name];
  if (!Shape) return null;
  return <Shape size={size} weight={weight || (GLYPHS.has(name) ? 'bold' : 'duotone')} className={`shrink-0 ${className}`} aria-hidden="true" />;
}
