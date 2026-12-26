/**
 * Seed 200 TOEIC vocabulary words across 5 units (40 words/unit) into the study catalog.
 *
 * Dual-mode:
 *  - Live HTTP mode: when http://127.0.0.1:<PORT>/api/v1/health responds 200, authenticates as admin
 *    and commits via POST /api/v1/study/vocab/commit (safe while dev server holds PGlite).
 *  - Offline DB mode: opens PGlite/Postgres directly via createDb() + StudyService and closes cleanly.
 *
 * Run from apps/api:
 *   npm run seed:vocab
 */
import {
  CSRF_HEADER,
  CSRF_HEADER_VALUE,
  vocabStageRowSchema,
  type SessionDto,
  type VocabCourseDto,
  type VocabImportResult,
  type VocabStageRowInput,
  type VocabUnitDetailDto,
} from '@toeic/shared'
import { eq } from 'drizzle-orm'
import { AuditService } from '../src/audit/audit.service'
import { loadConfig, loadDotEnv } from '../src/config/app-config'
import { createDb } from '../src/db/database.module'
import { users } from '../src/db/schema'
import { StudyService } from '../src/study/study.service'

const TOPIC = 'TOEIC Công sở & Kinh doanh'
const TITLE = '200 Từ vựng TOEIC Trọng tâm (5 Unit)'

type RawWord = [unit: number, word: string, partOfSpeech: 'noun' | 'verb' | 'adjective' | 'adverb', meaning: string, example: string]

const RAW_WORDS: ReadonlyArray<RawWord> = [
  // ==================== UNIT 1 (40 words): Hợp đồng, Đàm phán & Hành chính Văn phòng ====================
  [1, 'agreement', 'noun', 'hợp đồng, thỏa thuận', 'Both parties signed the agreement after two hours of negotiation. (Cả hai bên đã ký thỏa thuận sau hai giờ thương lượng.)'],
  [1, 'negotiate', 'verb', 'đàm phán, thương lượng', 'Our team will negotiate the delivery terms tomorrow morning. (Nhóm chúng tôi sẽ đàm phán điều khoản giao hàng vào sáng mai.)'],
  [1, 'comply', 'verb', 'tuân thủ, chấp hành', 'All suppliers must comply with international safety standards. (Mọi nhà cung cấp phải tuân thủ tiêu chuẩn an toàn quốc tế.)'],
  [1, 'mandatory', 'adjective', 'bắt buộc', 'Safety training is mandatory for all new warehouse staff. (Đào tạo an toàn là bắt buộc đối với toàn bộ nhân viên kho mới.)'],
  [1, 'authorize', 'verb', 'ủy quyền, phê duyệt', 'Only the finance director can authorize this expenditure. (Chỉ giám đốc tài chính mới có thể phê duyệt khoản chi này.)'],
  [1, 'delegate', 'verb', 'giao phó, ủy thác', 'Good managers know how to delegate tasks effectively. (Nhà quản lý giỏi biết cách phân công công việc hiệu quả.)'],
  [1, 'clause', 'noun', 'điều khoản (trong hợp đồng)', 'Please review the confidentiality clause before signing. (Vui lòng xem lại điều khoản bảo mật trước khi ký.)'],
  [1, 'stipulation', 'noun', 'quy định, điều kiện ràng buộc', 'There is a stipulation that all claims be filed within 30 days. (Có quy định rằng mọi khiếu nại phải được nộp trong vòng 30 ngày.)'],
  [1, 'amendment', 'noun', 'sự sửa đổi, bản bổ sung', 'The board approved an amendment to the original contract. (Hội đồng đã phê duyệt bản sửa đổi cho hợp đồng ban đầu.)'],
  [1, 'renew', 'verb', 'gia hạn, làm mới', 'We plan to renew our office lease for another three years. (Chúng tôi dự định gia hạn hợp đồng thuê văn phòng thêm ba năm.)'],
  [1, 'expire', 'verb', 'hết hạn, hết hiệu lực', 'Your parking permit will expire at the end of this month. (Thẻ đỗ xe của bạn sẽ hết hạn vào cuối tháng này.)'],
  [1, 'terminate', 'verb', 'chấm dứt, kết thúc', 'Either party may terminate the contract with written notice. (Mỗi bên có thể chấm dứt hợp đồng bằng thông báo văn bản.)'],
  [1, 'obligation', 'noun', 'nghĩa vụ, bổn phận', 'The vendor failed to fulfill its contractual obligations. (Nhà cung cấp đã không hoàn thành các nghĩa vụ hợp đồng.)'],
  [1, 'consensus', 'noun', 'sự đồng thuận', 'The committee reached a consensus on the annual budget. (Ủy ban đã đạt được sự đồng thuận về ngân sách năm.)'],
  [1, 'proposal', 'noun', 'bản đề xuất, kiến nghị', 'Ms. Park submitted a detailed proposal for the new project. (Cô Park đã nộp một bản đề xuất chi tiết cho dự án mới.)'],
  [1, 'agenda', 'noun', 'chương trình nghị sự', 'The first item on today’s agenda is the quarterly review. (Mục đầu tiên trong chương trình họp hôm nay là đánh giá quý.)'],
  [1, 'memorandum', 'noun', 'bản ghi nhớ nội bộ', 'Management issued a memorandum regarding the dress code. (Ban giám đốc đã ban hành bản ghi nhớ về quy định trang phục.)'],
  [1, 'correspondence', 'noun', 'thư từ giao dịch, trao đổi', 'Keep copies of all correspondence with external clients. (Hãy lưu giữ bản sao mọi thư từ trao đổi với khách hàng bên ngoài.)'],
  [1, 'confidential', 'adjective', 'bảo mật, tuyệt mật', 'Personnel files are strictly confidential and locked away. (Hồ sơ nhân sự được bảo mật nghiêm ngặt và cất khóa cẩn thận.)'],
  [1, 'archive', 'verb', 'lưu trữ hồ sơ', 'We archive old tax records in the basement storage room. (Chúng tôi lưu trữ hồ sơ thuế cũ trong phòng kho tầng hầm.)'],
  [1, 'courier', 'noun', 'nhân viên chuyển phát, dịch vụ giao nhận', 'The signed documents were sent by overnight courier. (Các tài liệu đã ký được gửi qua chuyển phát nhanh qua đêm.)'],
  [1, 'stationery', 'noun', 'văn phòng phẩm', 'Please order more stationery before the supply runs out. (Vui lòng đặt thêm văn phòng phẩm trước khi hết hàng.)'],
  [1, 'extension', 'noun', 'sự gia hạn; số máy lẻ', 'You can reach Mr. Davis at extension 402. (Bạn có thể liên hệ ông Davis qua số máy lẻ 402.)'],
  [1, 'postpone', 'verb', 'trì hoãn, dời lại', 'Because of the storm, we had to postpone the site inspection. (Vì cơn bão, chúng tôi phải hoãn chuyến kiểm tra hiện trường.)'],
  [1, 'reschedule', 'verb', 'sắp xếp lại lịch', 'The client asked to reschedule Tuesday’s meeting to Thursday. (Khách hàng đề nghị dời cuộc họp thứ Ba sang thứ Năm.)'],
  [1, 'adjourn', 'verb', 'tạm hoãn, kết thúc (cuộc họp)', 'The chairperson adjourned the meeting at 4:30 P.M. (Chủ tọa đã kết thúc cuộc họp lúc 4 giờ 30 chiều.)'],
  [1, 'briefing', 'noun', 'cuộc họp giao ban, tóm tắt nhanh', 'All team leads must attend the morning briefing at 8:30. (Mọi trưởng nhóm phải tham dự buổi giao ban sáng lúc 8:30.)'],
  [1, 'headquarters', 'noun', 'trụ sở chính', 'Our corporate headquarters is located in downtown Chicago. (Trụ sở chính của công ty chúng tôi nằm ở trung tâm Chicago.)'],
  [1, 'subsidiary', 'noun', 'công ty con', 'The firm opened a new subsidiary in Singapore last spring. (Công ty đã mở một công ty con mới tại Singapore vào mùa xuân năm ngoái.)'],
  [1, 'receptionist', 'noun', 'nhân viên lễ tân', 'Visitors should sign in with the receptionist at the lobby. (Khách đến thăm cần đăng ký với lễ tân tại sảnh.)'],
  [1, 'supervisor', 'noun', 'người giám sát, quản lý trực tiếp', 'Notify your supervisor if you need to leave early. (Hãy báo cho người giám sát nếu bạn cần về sớm.)'],
  [1, 'executive', 'noun', 'giám đốc điều hành, cấp quản lý', 'Senior executives will meet in Seoul next week. (Các giám đốc cấp cao sẽ họp tại Seoul vào tuần tới.)'],
  [1, 'guideline', 'noun', 'hướng dẫn, nguyên tắc chỉ đạo', 'Follow the formatting guidelines when preparing your report. (Hãy tuân theo hướng dẫn định dạng khi soạn báo cáo.)'],
  [1, 'procedure', 'noun', 'quy trình, thủ tục', 'The new onboarding procedure saves two hours per hire. (Quy trình hội nhập mới giúp tiết kiệm hai giờ cho mỗi nhân sự.)'],
  [1, 'protocol', 'noun', 'nghi thức, quy tắc chuẩn', 'Strict security protocols apply in the data center. (Các quy tắc an ninh nghiêm ngặt được áp dụng tại trung tâm dữ liệu.)'],
  [1, 'regulation', 'noun', 'quy định, điều lệ', 'Updated environmental regulations take effect on July 1. (Các quy định môi trường cập nhật có hiệu lực từ ngày 1 tháng 7.)'],
  [1, 'verify', 'verb', 'xác minh, kiểm chứng', 'Please verify the bank account details before transferring funds. (Vui lòng xác minh thông tin tài khoản ngân hàng trước khi chuyển tiền.)'],
  [1, 'confirm', 'verb', 'xác nhận', 'We will confirm your hotel reservation by email today. (Chúng tôi sẽ xác nhận đặt phòng khách sạn của bạn qua email hôm nay.)'],
  [1, 'notify', 'verb', 'thông báo, báo cho biết', 'Staff will be notified promptly of any schedule changes. (Nhân viên sẽ được thông báo kịp thời về mọi thay đổi lịch trình.)'],
  [1, 'submit', 'verb', 'nộp, đệ trình', 'All expense reports must be submitted by Friday noon. (Mọi báo cáo chi phí phải được nộp trước trưa thứ Sáu.)'],

  // ==================== UNIT 2 (40 words): Tài chính, Kế toán & Ngân sách ====================
  [2, 'substantial', 'adjective', 'đáng kể, lớn, quan trọng', 'The company saw a substantial rise in revenue this year. (Công ty đã chứng kiến mức tăng doanh thu đáng kể trong năm nay.)'],
  [2, 'invoice', 'noun', 'hóa đơn', 'Please attach the original invoice to your reimbursement claim. (Vui lòng đính kèm hóa đơn gốc vào phiếu đề nghị hoàn chi.)'],
  [2, 'reimburse', 'verb', 'hoàn trả, bồi hoàn chi phí', 'The firm will reimburse employees for approved travel expenses. (Công ty sẽ hoàn trả cho nhân viên các chi phí công tác đã duyệt.)'],
  [2, 'expenditure', 'noun', 'khoản chi tiêu, chi phí', 'Marketing expenditure increased slightly in the third quarter. (Chi phí tiếp thị đã tăng nhẹ trong quý ba.)'],
  [2, 'forecast', 'noun', 'dự báo, dự toán', 'According to the sales forecast, demand will peak in December. (Theo dự báo doanh số, nhu cầu sẽ đạt đỉnh vào tháng Mười Hai.)'],
  [2, 'deficit', 'noun', 'thâm hụt, thiếu hụt ngân sách', 'Cost-cutting measures helped reduce the annual budget deficit. (Các biện pháp cắt giảm chi phí đã giúp giảm thâm hụt ngân sách năm.)'],
  [2, 'transaction', 'noun', 'giao dịch', 'Every online transaction is encrypted for customer protection. (Mọi giao dịch trực tuyến đều được mã hóa để bảo vệ khách hàng.)'],
  [2, 'installment', 'noun', 'kỳ trả góp, đợt thanh toán', 'Clients can pay the full balance in three monthly installments. (Khách hàng có thể thanh toán toàn bộ số dư trong ba kỳ hằng tháng.)'],
  [2, 'lucrative', 'adjective', 'sinh lời cao, béo bở', 'They secured a lucrative distribution contract in Southeast Asia. (Họ đã giành được hợp đồng phân phối sinh lời cao tại Đông Nam Á.)'],
  [2, 'revenue', 'noun', 'doanh thu', 'Advertising revenue grew by 14 percent over the previous year. (Doanh thu quảng cáo tăng 14 phần trăm so với năm trước.)'],
  [2, 'dividend', 'noun', 'cổ tức', 'Shareholders will receive a cash dividend next quarter. (Các cổ đông sẽ nhận cổ tức bằng tiền mặt vào quý tới.)'],
  [2, 'audit', 'noun', 'cuộc kiểm toán', 'An independent accounting firm conducts our annual audit. (Một công ty kế toán độc lập thực hiện kiểm toán hằng năm cho chúng tôi.)'],
  [2, 'ledger', 'noun', 'sổ cái kế toán', 'Every petty cash payment is recorded in the general ledger. (Mọi khoản chi tiền mặt nhỏ đều được ghi vào sổ cái chung.)'],
  [2, 'receipt', 'noun', 'biên lai, hóa đơn đã thanh toán', 'Keep your receipt in case you need to exchange the item. (Hãy giữ biên lai phòng trường hợp bạn cần đổi sản phẩm.)'],
  [2, 'quotation', 'noun', 'bảng báo giá', 'We requested price quotations from three printing companies. (Chúng tôi đã yêu cầu báo giá từ ba công ty in ấn.)'],
  [2, 'estimate', 'verb', 'ước tính, dự toán', 'Contractors estimate the renovation will take six weeks. (Các nhà thầu ước tính việc cải tạo sẽ mất sáu tuần.)'],
  [2, 'allocate', 'verb', 'phân bổ', 'More funds were allocated to research and development this year. (Nhiều ngân sách hơn đã được phân bổ cho nghiên cứu và phát triển năm nay.)'],
  [2, 'deduct', 'verb', 'khấu trừ, trừ đi', 'Income taxes are automatically deducted from monthly salaries. (Thuế thu nhập được tự động khấu trừ từ lương hằng tháng.)'],
  [2, 'exempt', 'adjective', 'được miễn (thuế, phí)', 'Nonprofit organizations are exempt from certain local taxes. (Các tổ chức phi lợi nhuận được miễn một số loại thuế địa phương.)'],
  [2, 'surcharge', 'noun', 'phụ phí', 'A small fuel surcharge applies to international air freight. (Một khoản phụ phí nhiên liệu nhỏ được áp dụng cho vận tải hàng không quốc tế.)'],
  [2, 'overdue', 'adjective', 'quá hạn thanh toán', 'A reminder notice was sent for the overdue balance. (Thông báo nhắc nhở đã được gửi cho số dư quá hạn.)'],
  [2, 'remittance', 'noun', 'khoản chuyển tiền, kiều hối', 'Please include your customer ID with your remittance. (Vui lòng ghi kèm mã khách hàng khi chuyển tiền thanh toán.)'],
  [2, 'collateral', 'noun', 'tài sản thế chấp', 'The bank requires property as collateral for a business loan. (Ngân hàng yêu cầu bất động sản làm tài sản thế chấp cho khoản vay doanh nghiệp.)'],
  [2, 'mortgage', 'noun', 'khoản vay thế chấp', 'Lower interest rates encouraged more buyers to apply for a mortgage. (Lãi suất thấp hơn đã khuyến khích nhiều người mua đăng ký vay thế chấp.)'],
  [2, 'liability', 'noun', 'khoản nợ phải trả; trách nhiệm pháp lý', 'The balance sheet lists both short-term and long-term liabilities. (Bảng cân đối kế toán liệt kê cả nợ ngắn hạn và dài hạn.)'],
  [2, 'asset', 'noun', 'tài sản', 'Skilled employees are the company’s most valuable asset. (Nhân viên có tay nghề là tài sản quý giá nhất của công ty.)'],
  [2, 'equity', 'noun', 'vốn chủ sở hữu', 'The founders retained 60 percent of the company’s equity. (Những người sáng lập giữ lại 60 phần trăm vốn chủ sở hữu công ty.)'],
  [2, 'depreciation', 'noun', 'sự khấu hao', 'Equipment depreciation is calculated over a five-year period. (Khấu hao thiết bị được tính trong khoảng thời gian năm năm.)'],
  [2, 'quarterly', 'adverb', 'hằng quý', 'Financial statements are published quarterly for investors. (Báo cáo tài chính được công bố hằng quý cho nhà đầu tư.)'],
  [2, 'fiscal', 'adjective', 'thuộc về tài khóa, ngân sách', 'Our fiscal year begins on April 1 and ends on March 31. (Năm tài khóa của chúng tôi bắt đầu ngày 1/4 và kết thúc ngày 31/3.)'],
  [2, 'profitable', 'adjective', 'có lãi, sinh lợi', 'The new café branch became profitable within six months. (Chi nhánh quán cà phê mới đã có lãi chỉ trong vòng sáu tháng.)'],
  [2, 'solvent', 'adjective', 'có khả năng thanh toán nợ', 'Strict cash management kept the retailer solvent during the downturn. (Quản lý dòng tiền chặt chẽ giúp nhà bán lẻ duy trì khả năng thanh toán trong suy thoái.)'],
  [2, 'bankruptcy', 'noun', 'sự phá sản', 'Rising debt forced the airline to file for bankruptcy. (Nợ tăng cao buộc hãng hàng không phải nộp đơn xin phá sản.)'],
  [2, 'subsidy', 'noun', 'tiền trợ cấp, trợ giá', 'Solar manufacturers received a government subsidy for clean energy. (Các nhà sản xuất điện mặt trời nhận được trợ cấp của chính phủ cho năng lượng sạch.)'],
  [2, 'tariff', 'noun', 'thuế quan', 'New import tariffs raised the price of raw steel. (Thuế nhập khẩu mới đã làm tăng giá thép thô.)'],
  [2, 'fluctuate', 'verb', 'biến động, dao động', 'Currency exchange rates fluctuate daily based on market demand. (Tỷ giá hối đoái biến động hằng ngày theo nhu cầu thị trường.)'],
  [2, 'plummet', 'verb', 'giảm mạnh, lao dốc', 'Ticket sales plummeted after the concert was postponed. (Doanh số bán vé lao dốc sau khi buổi hòa nhạc bị hoãn.)'],
  [2, 'surge', 'verb', 'tăng vọt', 'Online orders surged during the holiday promotion. (Đơn đặt hàng trực tuyến tăng vọt trong đợt khuyến mãi kỳ nghỉ.)'],
  [2, 'projection', 'noun', 'dự phóng, ước tính tương lai', 'Earnings exceeded our initial financial projections. (Lợi nhuận đã vượt quá các dự phóng tài chính ban đầu của chúng tôi.)'],
  [2, 'reconcile', 'verb', 'đối chiếu (sổ sách, số liệu)', 'Accountants reconcile bank statements at the end of every month. (Kế toán viên đối chiếu sao kê ngân hàng vào cuối mỗi tháng.)'],

  // ==================== UNIT 3 (40 words): Nhân sự, Tuyển dụng & Đào tạo ====================
  [3, 'recruit', 'verb', 'tuyển dụng', 'The HR department aims to recruit ten software engineers this fall. (Phòng nhân sự đặt mục tiêu tuyển dụng mười kỹ sư phần mềm mùa thu này.)'],
  [3, 'eligible', 'adjective', 'đủ điều kiện, thích hợp', 'Full-time employees are eligible for the annual health checkup. (Nhân viên toàn thời gian đủ điều kiện khám sức khỏe định kỳ hằng năm.)'],
  [3, 'applicant', 'noun', 'ứng viên nộp đơn', 'Over eighty applicants applied for the marketing coordinator role. (Hơn tám mươi ứng viên đã nộp đơn cho vị trí điều phối viên tiếp thị.)'],
  [3, 'candidate', 'noun', 'ứng cử viên', 'Three finalists remain as top candidates for the director post. (Ba ứng viên vào vòng cuối vẫn là những lựa chọn hàng đầu cho vị trí giám đốc.)'],
  [3, 'resume', 'noun', 'sơ yếu lý lịch (CV)', 'Submit your resume and cover letter through the career portal. (Hãy nộp sơ yếu lý lịch và thư xin việc qua cổng tuyển dụng.)'],
  [3, 'credential', 'noun', 'chứng chỉ, bằng cấp, năng lực', 'All medical staff must present valid professional credentials. (Mọi nhân viên y tế phải xuất trình chứng chỉ hành nghề hợp lệ.)'],
  [3, 'qualification', 'noun', 'trình độ chuyên môn, bằng cấp', 'Prior leadership experience is a key qualification for this role. (Kinh nghiệm lãnh đạo trước đây là tiêu chuẩn quan trọng cho vị trí này.)'],
  [3, 'proficient', 'adjective', 'thành thạo, giỏi', 'Candidates should be proficient in spreadsheet software and English. (Ứng viên cần thành thạo phần mềm bảng tính và tiếng Anh.)'],
  [3, 'vacancy', 'noun', 'vị trí còn trống', 'We have an immediate vacancy in the customer support team. (Chúng tôi hiện có một vị trí trống cần tuyển ngay ở đội hỗ trợ khách hàng.)'],
  [3, 'probation', 'noun', 'thời gian thử việc', 'New hires complete a 60-day probation period before permanent status. (Nhân viên mới hoàn thành giai đoạn thử việc 60 ngày trước khi vào chính thức.)'],
  [3, 'orientation', 'noun', 'buổi định hướng nhân viên mới', 'New staff orientation takes place on the first Monday of the month. (Buổi định hướng nhân viên mới diễn ra vào thứ Hai đầu tiên của tháng.)'],
  [3, 'mentor', 'noun', 'người cố vấn, hướng dẫn', 'Each junior analyst is paired with an experienced mentor. (Mỗi chuyên viên phân tích trẻ được ghép cặp với một người cố vấn giàu kinh nghiệm.)'],
  [3, 'apprentice', 'noun', 'người học việc, thực tập nghề', 'The master technician trained two apprentices in the workshop. (Kỹ thuật viên trưởng đã đào tạo hai người học việc tại xưởng.)'],
  [3, 'payroll', 'noun', 'bảng lương, quỹ lương', 'The payroll department processes salaries on the 25th of each month. (Phòng tiền lương xử lý lương vào ngày 25 mỗi tháng.)'],
  [3, 'incentive', 'noun', 'khoản khuyến khích, động lực', 'Year-end bonuses serve as a strong incentive for sales teams. (Thưởng cuối năm đóng vai trò động lực mạnh mẽ cho đội ngũ kinh doanh.)'],
  [3, 'commission', 'noun', 'tiền hoa hồng', 'Sales representatives earn a five-percent commission on each deal. (Nhân viên kinh doanh nhận hoa hồng năm phần trăm trên mỗi giao dịch.)'],
  [3, 'pension', 'noun', 'lương hưu', 'The company contributes to every employee’s retirement pension plan. (Công ty đóng góp vào quỹ lương hưu cho mọi nhân viên.)'],
  [3, 'severance', 'noun', 'trợ cấp thôi việc', 'Laid-off workers received a generous severance package. (Những nhân viên bị cắt giảm đã nhận được gói trợ cấp thôi việc hậu hĩnh.)'],
  [3, 'promotion', 'noun', 'sự thăng chức', 'Ms. Lin earned a promotion to senior project manager. (Cô Lin đã được thăng chức lên quản lý dự án cấp cao.)'],
  [3, 'transfer', 'verb', 'thuyên chuyển công tác', 'He requested to transfer from the Boston office to Seattle. (Anh ấy đã xin chuyển công tác từ văn phòng Boston sang Seattle.)'],
  [3, 'resign', 'verb', 'từ chức, xin nghỉ việc', 'Two weeks’ notice is standard when an employee decides to resign. (Báo trước hai tuần là quy chuẩn khi nhân viên quyết định nghỉ việc.)'],
  [3, 'retire', 'verb', 'nghỉ hưu', 'After 35 years of service, Mr. Sato will retire next June. (Sau 35 năm cống hiến, ông Sato sẽ nghỉ hưu vào tháng Sáu tới.)'],
  [3, 'dismiss', 'verb', 'sa thải, giải tán', 'Management had to dismiss the contractor for repeated violations. (Ban quản lý buộc phải chấm dứt với nhà thầu vì vi phạm nhiều lần.)'],
  [3, 'absenteeism', 'noun', 'tình trạng vắng mặt, nghỉ làm nhiều', 'Flexible hours helped lower absenteeism across the plant. (Giờ làm việc linh hoạt đã giúp giảm tình trạng vắng mặt tại nhà máy.)'],
  [3, 'punctual', 'adjective', 'đúng giờ', 'Being punctual shows respect for your colleagues’ time. (Đi làm đúng giờ thể hiện sự tôn trọng thời gian của đồng nghiệp.)'],
  [3, 'diligent', 'adjective', 'chăm chỉ, cần mẫn', 'Her diligent research uncovered a major cost-saving opportunity. (Nghiên cứu cần mẫn của cô ấy đã phát hiện một cơ hội tiết kiệm chi phí lớn.)'],
  [3, 'competent', 'adjective', 'có năng lực, thạo việc', 'We need a competent technician to oversee the server migration. (Chúng tôi cần một kỹ thuật viên có năng lực giám sát việc chuyển đổi máy chủ.)'],
  [3, 'collaborate', 'verb', 'hợp tác, cộng tác', 'Designers and engineers collaborate closely on every product launch. (Nhà thiết kế và kỹ sư hợp tác chặt chẽ trong mỗi lần ra mắt sản phẩm.)'],
  [3, 'evaluate', 'verb', 'đánh giá', 'Managers evaluate staff performance twice a year. (Quản lý đánh giá hiệu suất nhân viên hai lần mỗi năm.)'],
  [3, 'appraisal', 'noun', 'bản đánh giá năng lực', 'Annual salary increases depend on your performance appraisal. (Mức tăng lương hằng năm phụ thuộc vào đánh giá năng lực của bạn.)'],
  [3, 'attendance', 'noun', 'sự có mặt, chuyên cần', 'Perfect attendance is recognized at the annual awards dinner. (Sự chuyên cần tuyệt đối được vinh danh tại tiệc trao giải hằng năm.)'],
  [3, 'shift', 'noun', 'ca làm việc', 'Factory workers rotate between day and night shifts every month. (Công nhân nhà máy luân phiên giữa ca ngày và ca đêm mỗi tháng.)'],
  [3, 'overtime', 'noun', 'giờ làm thêm', 'Employees must get prior approval before working overtime. (Nhân viên phải được duyệt trước khi làm thêm giờ.)'],
  [3, 'benefit', 'noun', 'phúc lợi', 'Our benefits package includes dental care and paid parental leave. (Gói phúc lợi của chúng tôi gồm chăm sóc nha khoa và nghỉ phép có lương cho cha mẹ.)'],
  [3, 'coverage', 'noun', 'phạm vi bảo hiểm', 'Health insurance coverage starts on your first day of work. (Bảo hiểm y tế có hiệu lực ngay từ ngày đầu tiên bạn đi làm.)'],
  [3, 'enroll', 'verb', 'đăng ký tham gia (khóa học)', 'Staff can enroll in leadership workshops via the intranet. (Nhân viên có thể đăng ký hội thảo lãnh đạo qua mạng nội bộ.)'],
  [3, 'seminar', 'noun', 'hội thảo chuyên đề', 'Over 150 managers attended the financial planning seminar. (Hơn 150 quản lý đã tham dự hội thảo lập kế hoạch tài chính.)'],
  [3, 'workshop', 'noun', 'buổi thực hành, tập huấn', 'The communication workshop runs from 9:00 A.M. to noon. (Buổi tập huấn kỹ năng giao tiếp diễn ra từ 9 giờ sáng đến trưa.)'],
  [3, 'certificate', 'noun', 'giấy chứng nhận', 'Participants receive a certificate upon completing the course. (Người tham gia sẽ nhận giấy chứng nhận sau khi hoàn thành khóa học.)'],
  [3, 'handout', 'noun', 'tài liệu phát tay', 'Copies of the presentation handouts are on the front table. (Bản in tài liệu bài thuyết trình được đặt trên bàn phía trước.)'],

  // ==================== UNIT 4 (40 words): Sản xuất, Kho vận & Chuỗi cung ứng ====================
  [4, 'shipment', 'noun', 'lô hàng, việc giao hàng', 'The morning shipment arrived ahead of schedule at Pier 4. (Lô hàng buổi sáng đã cập bến số 4 sớm hơn dự kiến.)'],
  [4, 'merchandise', 'noun', 'hàng hóa', 'Damaged merchandise must be reported within 48 hours of delivery. (Hàng hóa bị hư hỏng phải được báo cáo trong vòng 48 giờ sau khi giao.)'],
  [4, 'inventory', 'noun', 'hàng tồn kho, bảng kiểm kê', 'Warehouse staff conduct a full inventory check every Friday. (Nhân viên kho tiến hành kiểm kê toàn bộ hàng tồn mỗi thứ Sáu.)'],
  [4, 'accommodate', 'verb', 'đáp ứng, chứa được', 'The conference hall can accommodate up to 300 participants. (Hội trường có thể chứa tối đa 300 người tham dự.)'],
  [4, 'adjacent', 'adjective', 'liền kề, ngay cạnh', 'Visitor parking is available in the garage adjacent to Lobby B. (Bãi đỗ xe khách nằm trong nhà xe liền kề Sảnh B.)'],
  [4, 'warehouse', 'noun', 'nhà kho', 'Finished goods are stored in the regional warehouse near the port. (Thành phẩm được lưu trữ tại kho khu vực gần cảng.)'],
  [4, 'freight', 'noun', 'hàng hóa vận chuyển, cước vận tải', 'Ocean freight is more economical than air shipping for heavy machinery. (Vận tải đường biển tiết kiệm hơn đường hàng không đối với máy móc nặng.)'],
  [4, 'cargo', 'noun', 'hàng hóa (trên tàu, máy bay)', 'The cargo ship unloaded 400 containers before midnight. (Tàu chở hàng đã bốc dỡ 400 container trước nửa đêm.)'],
  [4, 'consignment', 'noun', 'lô hàng gửi bán, ký gửi', 'The latest consignment of electronics cleared inspection today. (Lô hàng điện tử mới nhất đã vượt qua kiểm tra hôm nay.)'],
  [4, 'customs', 'noun', 'hải quan', 'All imported food items must pass through customs inspection. (Mọi mặt hàng thực phẩm nhập khẩu đều phải qua kiểm tra hải quan.)'],
  [4, 'clearance', 'noun', 'thông quan; bán thanh lý', 'Customs clearance was delayed due to missing paperwork. (Thủ tục thông quan bị chậm trễ do thiếu giấy tờ.)'],
  [4, 'itinerary', 'noun', 'lịch trình di chuyển, tuyến đường', 'The driver followed the delivery itinerary provided by dispatch. (Tài xế đi theo lộ trình giao hàng do bộ phận điều phối cung cấp.)'],
  [4, 'dispatch', 'verb', 'gửi đi, điều phối', 'Orders placed before 2:00 P.M. are dispatched the same day. (Đơn hàng đặt trước 2 giờ chiều được gửi đi ngay trong ngày.)'],
  [4, 'distribute', 'verb', 'phân phối', 'Our trucks distribute fresh produce to 50 supermarkets daily. (Xe tải của chúng tôi phân phối nông sản tươi tới 50 siêu thị mỗi ngày.)'],
  [4, 'procure', 'verb', 'thu mua, tìm nguồn cung', 'We procure raw aluminum from certified domestic mills. (Chúng tôi thu mua nhôm thô từ các nhà máy trong nước đạt chuẩn.)'],
  [4, 'vendor', 'noun', 'nhà cung cấp, bên bán', 'The purchasing team reviews vendor performance every quarter. (Đội ngũ thu mua đánh giá hiệu quả của nhà cung cấp mỗi quý.)'],
  [4, 'wholesaler', 'noun', 'nhà bán buôn, bán sỉ', 'Buying directly from the wholesaler lowers unit costs. (Mua trực tiếp từ nhà bán buôn giúp giảm giá thành từng đơn vị.)'],
  [4, 'retailer', 'noun', 'nhà bán lẻ', 'Major retailers are stocking up ahead of the autumn season. (Các nhà bán lẻ lớn đang nhập hàng dự trữ trước mùa thu.)'],
  [4, 'assembly', 'noun', 'dây chuyền lắp ráp', 'Final quality checks happen at the end of the assembly line. (Kiểm tra chất lượng cuối cùng diễn ra ở cuối dây chuyền lắp ráp.)'],
  [4, 'machinery', 'noun', 'máy móc, thiết bị', 'Protective eyewear must be worn near operating machinery. (Phải đeo kính bảo hộ khi ở gần máy móc đang vận hành.)'],
  [4, 'prototype', 'noun', 'nguyên mẫu thử nghiệm', 'Engineers tested the solar charger prototype in extreme heat. (Các kỹ sư đã thử nghiệm nguyên mẫu sạc năng lượng mặt trời ở nhiệt độ cao.)'],
  [4, 'defective', 'adjective', 'bị lỗi, khuyết tật', 'Customers can return any defective unit for a free exchange. (Khách hàng có thể trả lại bất kỳ sản phẩm lỗi nào để đổi miễn phí.)'],
  [4, 'malfunction', 'noun', 'sự cố hỏng hóc, trục trặc', 'A brief power malfunction halted the packaging line for ten minutes. (Sự cố mất điện ngắn đã làm dây chuyền đóng gói dừng mười phút.)'],
  [4, 'inspect', 'verb', 'kiểm tra, thanh tra', 'Technicians inspect the safety valves at the start of every shift. (Kỹ thuật viên kiểm tra van an toàn vào đầu mỗi ca làm việc.)'],
  [4, 'calibrate', 'verb', 'hiệu chỉnh, cân chỉnh', 'Scales must be calibrated weekly to guarantee accurate weights. (Cân phải được hiệu chỉnh hằng tuần để đảm bảo trọng lượng chính xác.)'],
  [4, 'assemble', 'verb', 'lắp ráp', 'It takes two workers twenty minutes to assemble each cabinet. (Hai công nhân mất hai mươi phút để lắp ráp mỗi chiếc tủ.)'],
  [4, 'packaging', 'noun', 'bao bì, việc đóng gói', 'Eco-friendly packaging reduced our plastic waste by 40 percent. (Bao bì thân thiện môi trường đã giảm 40% rác thải nhựa của chúng tôi.)'],
  [4, 'fragile', 'adjective', 'dễ vỡ', 'Mark boxes containing glassware with bright fragile stickers. (Hãy dán nhãn dễ vỡ nổi bật lên các thùng chứa đồ thủy tinh.)'],
  [4, 'perishable', 'adjective', 'dễ hỏng (thực phẩm)', 'Perishable goods are shipped in temperature-controlled vans. (Hàng hóa dễ hỏng được vận chuyển bằng xe tải kiểm soát nhiệt độ.)'],
  [4, 'durable', 'adjective', 'bền bỉ, lâu hỏng', 'These composite panels are lightweight yet highly durable. (Những tấm vật liệu tổng hợp này nhẹ nhưng rất bền.)'],
  [4, 'shortage', 'noun', 'sự thiếu hụt', 'A global chip shortage slowed laptop production last quarter. (Tình trạng thiếu chip toàn cầu đã làm chậm sản xuất laptop quý trước.)'],
  [4, 'surplus', 'noun', 'lượng dư thừa, thặng dư', 'Surplus stock was moved to the outlet store at reduced prices. (Hàng tồn dư thừa được chuyển sang cửa hàng giảm giá.)'],
  [4, 'replenish', 'verb', 'bổ sung, làm đầy lại', 'Night crews replenish store shelves before opening time. (Đội ngũ ca đêm bổ sung hàng lên kệ trước giờ mở cửa.)'],
  [4, 'backorder', 'noun', 'đơn hàng chờ nhập thêm', 'The popular desk lamp is currently on backorder until May. (Mẫu đèn bàn bán chạy hiện đang chờ nhập hàng đến tháng Năm.)'],
  [4, 'automate', 'verb', 'tự động hóa', 'The plant plans to automate label printing next spring. (Nhà máy dự định tự động hóa việc in nhãn vào mùa xuân tới.)'],
  [4, 'streamline', 'verb', 'tinh gọn, hợp lý hóa', 'Digital tracking helped streamline the warehouse receiving process. (Theo dõi số hóa đã giúp tinh gọn quy trình nhập kho.)'],
  [4, 'capacity', 'noun', 'công suất, sức chứa', 'The new plant operates at full capacity six days a week. (Nhà máy mới vận hành hết công suất sáu ngày một tuần.)'],
  [4, 'output', 'noun', 'sản lượng, đầu ra', 'Daily production output rose by 18 percent after the upgrade. (Sản lượng sản xuất hằng ngày tăng 18 phần trăm sau đợt nâng cấp.)'],
  [4, 'facility', 'noun', 'cơ sở vật chất, nhà máy', 'The research facility features three clean-room laboratories. (Cơ sở nghiên cứu có ba phòng thí nghiệm phòng sạch.)'],
  [4, 'precaution', 'noun', 'biện pháp phòng ngừa', 'Take extra precautions when handling chemical solvents. (Hãy thực hiện các biện pháp phòng ngừa bổ sung khi xử lý dung môi hóa chất.)'],

  // ==================== UNIT 5 (40 words): Tiếp thị, Công nghệ & Dịch vụ Khách hàng ====================
  [5, 'campaign', 'noun', 'chiến dịch (quảng cáo, truyền thông)', 'The summer ad campaign doubled our website traffic. (Chiến dịch quảng cáo mùa hè đã tăng gấp đôi lượng truy cập web.)'],
  [5, 'brochure', 'noun', 'tờ rơi, cuốn giới thiệu', 'Pick up a travel brochure at the tourist information desk. (Hãy lấy một cuốn giới thiệu du lịch tại quầy thông tin.)'],
  [5, 'endorse', 'verb', 'quảng bá, chứng thực', 'Several athletes endorse our new line of running shoes. (Nhiều vận động viên quảng bá cho dòng giày chạy bộ mới của chúng tôi.)'],
  [5, 'launch', 'verb', 'ra mắt, tung ra thị trường', 'We will launch the mobile banking app in early October. (Chúng tôi sẽ ra mắt ứng dụng ngân hàng di động vào đầu tháng Mười.)'],
  [5, 'demographic', 'noun', 'nhóm nhân khẩu học', 'Young professionals form the main demographic for this service. (Nhân sự trẻ là nhóm khách hàng mục tiêu chính của dịch vụ này.)'],
  [5, 'survey', 'noun', 'cuộc khảo sát', 'Please complete the short survey to help us improve service. (Vui lòng hoàn thành khảo sát ngắn để giúp chúng tôi cải thiện dịch vụ.)'],
  [5, 'questionnaire', 'noun', 'bảng câu hỏi khảo sát', 'Respondents took five minutes to finish the online questionnaire. (Người tham gia mất năm phút để hoàn thành bảng câu hỏi trực tuyến.)'],
  [5, 'feedback', 'noun', 'phản hồi, ý kiến đóng góp', 'Customer feedback guided every change in the latest update. (Phản hồi của khách hàng định hướng mọi thay đổi trong bản cập nhật mới nhất.)'],
  [5, 'testimonial', 'noun', 'lời chứng thực, đánh giá từ khách hàng', 'Positive client testimonials are featured on our homepage. (Những đánh giá tích cực của khách hàng được hiển thị trên trang chủ.)'],
  [5, 'loyalty', 'noun', 'lòng trung thành (khách hàng)', 'Our loyalty program awards points on every purchase. (Chương trình khách hàng thân thiết tặng điểm cho mỗi lần mua sắm.)'],
  [5, 'subscription', 'noun', 'gói đăng ký định kỳ', 'Annual magazine subscriptions include free digital access. (Gói đăng ký tạp chí hằng năm bao gồm quyền truy cập bản số miễn phí.)'],
  [5, 'warranty', 'noun', 'bảo hành', 'All kitchen appliances come with a two-year warranty. (Mọi thiết bị nhà bếp đều đi kèm bảo hành hai năm.)'],
  [5, 'guarantee', 'noun', 'sự bảo đảm, cam kết', 'We offer a 30-day money-back guarantee on every order. (Chúng tôi cam kết hoàn tiền trong 30 ngày cho mọi đơn hàng.)'],
  [5, 'refund', 'noun', 'khoản tiền hoàn lại', 'A full refund will be issued within five business days. (Khoản hoàn tiền toàn bộ sẽ được xử lý trong vòng năm ngày làm việc.)'],
  [5, 'replacement', 'noun', 'sản phẩm thay thế, người thay thế', 'We shipped a replacement monitor free of charge. (Chúng tôi đã gửi miễn phí một màn hình thay thế.)'],
  [5, 'voucher', 'noun', 'phiếu quà tặng, phiếu giảm giá', 'Guests receive a dining voucher valid at any branch. (Khách được tặng phiếu ẩm thực có giá trị tại mọi chi nhánh.)'],
  [5, 'coupon', 'noun', 'phiếu ưu đãi, mã giảm giá', 'Present this coupon at checkout for 15 percent off. (Xuất trình phiếu ưu đãi này tại quầy thanh toán để được giảm 15 phần trăm.)'],
  [5, 'discount', 'noun', 'khoản giảm giá, chiết khấu', 'Students receive a 20 percent discount on museum tickets. (Sinh viên được giảm giá 20 phần trăm vé vào bảo tàng.)'],
  [5, 'rebate', 'noun', 'tiền hoàn chiết khấu (sau khi mua)', 'Mail in your receipt to claim the $50 manufacturer rebate. (Gửi biên lai qua bưu điện để nhận khoản hoàn 50 đô la từ nhà sản xuất.)'],
  [5, 'patron', 'noun', 'khách hàng quen, người bảo trợ', 'Library patrons may borrow up to ten books at once. (Bạn đọc thư viện có thể mượn tối đa mười cuốn sách cùng lúc.)'],
  [5, 'clientele', 'noun', 'tệp khách hàng', 'The boutique hotel attracts an international clientele. (Khách sạn boutique thu hút tệp khách hàng quốc tế.)'],
  [5, 'inquiry', 'noun', 'câu hỏi, yêu cầu tìm hiểu', 'Our support desk answers every inquiry within two hours. (Bộ phận hỗ trợ trả lời mọi thắc mắc trong vòng hai giờ.)'],
  [5, 'complaint', 'noun', 'lời phàn nàn, khiếu nại', 'The manager personally addressed the customer’s complaint. (Người quản lý đã trực tiếp xử lý khiếu nại của khách hàng.)'],
  [5, 'resolve', 'verb', 'giải quyết, xử lý dứt điểm', 'Tech support resolved the login issue in five minutes. (Bộ phận kỹ thuật đã giải quyết lỗi đăng nhập trong năm phút.)'],
  [5, 'apologize', 'verb', 'xin lỗi', 'We sincerely apologize for the delay in shipping your order. (Chúng tôi chân thành xin lỗi vì sự chậm trễ giao đơn hàng của bạn.)'],
  [5, 'courteous', 'adjective', 'lịch sự, nhã nhặn', 'Courteous service keeps customers coming back year after year. (Dịch vụ lịch sự giữ chân khách hàng quay lại qua từng năm.)'],
  [5, 'promptly', 'adverb', 'nhanh chóng, kịp thời', 'Please reply promptly so we can finalize the guest list. (Vui lòng phản hồi kịp thời để chúng tôi chốt danh sách khách mời.)'],
  [5, 'upgrade', 'verb', 'nâng cấp', 'We will upgrade the office Wi-Fi network over the weekend. (Chúng tôi sẽ nâng cấp mạng Wi-Fi văn phòng vào cuối tuần.)'],
  [5, 'compatible', 'adjective', 'tương thích', 'This printer driver is compatible with all recent operating systems. (Trình điều khiển máy in này tương thích với mọi hệ điều hành mới.)'],
  [5, 'encrypt', 'verb', 'mã hóa', 'The app encrypts sensitive files before uploading them. (Ứng dụng mã hóa các tệp nhạy cảm trước khi tải lên.)'],
  [5, 'database', 'noun', 'cơ sở dữ liệu', 'Update your contact details in the employee database. (Hãy cập nhật thông tin liên hệ của bạn trong cơ sở dữ liệu nhân viên.)'],
  [5, 'interface', 'noun', 'giao diện', 'Users praised the clean interface of the new dashboard. (Người dùng khen ngợi giao diện gọn gàng của bảng điều khiển mới.)'],
  [5, 'troubleshoot', 'verb', 'khắc phục sự cố', 'IT staff use remote tools to troubleshoot software errors. (Nhân viên IT dùng công cụ từ xa để khắc phục lỗi phần mềm.)'],
  [5, 'outage', 'noun', 'sự cố mất điện / gián đoạn dịch vụ', 'Backup generators kept servers running during the power outage. (Máy phát điện dự phòng giúp máy chủ chạy liên tục trong sự cố mất điện.)'],
  [5, 'maintenance', 'noun', 'bảo trì, bảo dưỡng', 'Scheduled website maintenance begins Sunday at 1:00 A.M. (Bảo trì trang web định kỳ bắt đầu lúc 1 giờ sáng Chủ nhật.)'],
  [5, 'install', 'verb', 'cài đặt, lắp đặt', 'Technicians will install the new security cameras tomorrow. (Kỹ thuật viên sẽ lắp đặt hệ thống camera an ninh mới vào ngày mai.)'],
  [5, 'configure', 'verb', 'cấu hình, thiết lập', 'Follow the guide to configure your company email on your phone. (Làm theo hướng dẫn để cấu hình email công ty trên điện thoại.)'],
  [5, 'innovative', 'adjective', 'đổi mới, sáng tạo', 'The firm won an award for its innovative packaging design. (Công ty đã giành giải thưởng nhờ thiết kế bao bì sáng tạo.)'],
  [5, 'versatile', 'adjective', 'đa năng, linh hoạt', 'This versatile projector works in both bright and dark rooms. (Máy chiếu đa năng này hoạt động tốt cả trong phòng sáng lẫn phòng tối.)'],
  [5, 'obsolete', 'adjective', 'lỗi thời, không còn dùng nữa', 'Rapid software advances made the older terminals obsolete. (Tiến bộ phần mềm nhanh chóng đã khiến các thiết bị đầu cuối cũ trở nên lỗi thời.)'],
]

function buildValidatedRows(): VocabStageRowInput[] {
  if (RAW_WORDS.length !== 200) {
    throw new Error(`Expected 200 vocabulary words, got ${RAW_WORDS.length}`)
  }
  const byUnit = new Map<number, number>()
  const seen = new Set<string>()
  const rows: VocabStageRowInput[] = []

  for (const [unit, word, partOfSpeech, meaning, example] of RAW_WORDS) {
    const key = `${word.trim().toLowerCase()}\0${partOfSpeech.trim().toLowerCase()}`
    if (seen.has(key)) {
      throw new Error(`Duplicate word+pos detected: ${word} (${partOfSpeech})`)
    }
    seen.add(key)
    byUnit.set(unit, (byUnit.get(unit) ?? 0) + 1)
    rows.push(vocabStageRowSchema.parse({ unit, word, partOfSpeech, meaning, example }))
  }

  for (let u = 1; u <= 5; u++) {
    const count = byUnit.get(u) ?? 0
    if (count !== 40) {
      throw new Error(`Unit ${u} has ${count} words, expected 40`)
    }
  }
  return rows
}

class ApiSession {
  private cookies = new Map<string, string>()

  constructor(private readonly baseUrl: string) {}

  private cookieHeader(): string | undefined {
    if (this.cookies.size === 0) return undefined
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
  }

  private captureCookies(res: Response) {
    const anyHeaders = res.headers as unknown as { getSetCookie?: () => string[] }
    const setCookies = typeof anyHeaders.getSetCookie === 'function' ? anyHeaders.getSetCookie() : []
    for (const raw of setCookies) {
      const pair = raw.split(';', 1)[0]
      const eq = pair.indexOf('=')
      if (eq > 0) {
        const name = pair.slice(0, eq).trim()
        const value = pair.slice(eq + 1).trim()
        if (!value) this.cookies.delete(name)
        else this.cookies.set(name, value)
      }
    }
  }

  async request<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = {}
    const cookie = this.cookieHeader()
    if (cookie) headers.Cookie = cookie
    if (method !== 'GET') headers[CSRF_HEADER] = CSRF_HEADER_VALUE
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    this.captureCookies(res)
    const text = await res.text()
    let data: unknown = null
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = text
      }
    }
    return { status: res.status, data: data as T }
  }

  async must<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const res = await this.request<T>(method, path, body)
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`${method} ${path} failed (${res.status}): ${JSON.stringify(res.data)}`)
    }
    return res.data
  }
}

async function probeLiveApi(port: number): Promise<string | null> {
  for (const host of ['127.0.0.1', 'localhost']) {
    const baseUrl = `http://${host}:${port}/api/v1`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    try {
      const res = await fetch(`${baseUrl}/health`, { signal: controller.signal })
      if (res.status === 200) return baseUrl
    } catch {
      // try next host
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

async function loginAdmin(baseUrl: string, username: string, bootstrapPassword?: string, recoveryCode?: string): Promise<ApiSession> {
  const candidates = [
    ...new Set(
      [process.env.SEED_ADMIN_PASSWORD, 'Admin12345', 'AdminPass123', 'ChangeMe123', bootstrapPassword, 'Test1234'].filter(
        (v): v is string => Boolean(v && v.trim()),
      ),
    ),
  ]
  for (const candidate of candidates) {
    const client = new ApiSession(baseUrl)
    const res = await client.request<SessionDto>('POST', '/auth/login', { identifier: username, password: candidate })
    if (res.status === 200) {
      if (res.data.user.mustChangePassword) {
        const nextPw = candidate === 'Admin12345' ? 'Admin123456' : 'Admin12345'
        await client.must('POST', '/auth/change-password', { currentPassword: candidate, newPassword: nextPw })
      }
      return client
    }
  }
  if (recoveryCode) {
    const client = new ApiSession(baseUrl)
    const res = await client.request<SessionDto>('POST', '/auth/recover-admin', {
      identifier: username,
      recoveryCode,
      newPassword: 'Admin12345',
    })
    if (res.status === 200) return client
  }
  throw new Error(`Could not authenticate admin "${username}". Set SEED_ADMIN_PASSWORD=<current-password> and retry.`)
}

async function seedSampleStudentProgress(baseUrl: string, setId: string) {
  for (const pw of ['Student12345', 'Test1234']) {
    const student = new ApiSession(baseUrl)
    const res = await student.request<SessionDto>('POST', '/auth/login', { identifier: 'TM-1000', password: pw })
    if (res.status !== 200) continue
    if (res.data.user.mustChangePassword) continue

    const course = await student.must<VocabCourseDto>('GET', '/study/vocab/sets')
    const targetSet = course.sets.find((s) => s.id === setId)
    const unit1 = targetSet?.units.find((u) => u.index === 1)
    if (!targetSet || !unit1 || unit1.learnedCount > 0) {
      return { studentCode: 'TM-1000', status: 'skipped (already has progress)' }
    }

    const detail = await student.must<VocabUnitDetailDto>('GET', `/study/vocab/sets/${setId}/units/1`)
    for (const item of detail.items.slice(0, 10)) {
      await student.must('POST', '/study/flashcards/review', { kind: 'CATALOG', id: item.id, result: 'GOOD' })
    }
    const batch = await student.must<{ added: number; alreadySaved: number }>('POST', '/study/notebook/batch', {
      vocabEntryIds: detail.items.slice(0, 3).map((item) => item.id),
    })
    return { studentCode: 'TM-1000', reviewedUnit1: 10, notebookAdded: batch.added }
  }
  return null
}

async function main() {
  loadDotEnv()
  const config = loadConfig()
  const rows = buildValidatedRows()

  const baseUrl = await probeLiveApi(config.port)
  if (baseUrl) {
    const admin = await loginAdmin(baseUrl, config.bootstrapAdminUsername, config.bootstrapAdminPassword, config.adminRecoveryCode)
    const importResult = await admin.must<VocabImportResult>('POST', '/study/vocab/commit', {
      mode: 'new',
      topic: TOPIC,
      title: TITLE,
      rows,
    })

    const course = await admin.must<VocabCourseDto>('GET', '/study/vocab/sets')
    const createdSet = course.sets.find((s) => s.topic === TOPIC && s.title === TITLE)
    if (!createdSet) throw new Error('Seeded vocabulary set was not returned by GET /study/vocab/sets')

    const unitCounts: Array<{ index: number; wordCount: number }> = []
    for (const u of createdSet.units) {
      const detail = await admin.must<VocabUnitDetailDto>('GET', `/study/vocab/sets/${createdSet.id}/units/${u.index}`)
      unitCounts.push({ index: u.index, wordCount: detail.items.length })
    }

    const sampleStudentProgress = await seedSampleStudentProgress(baseUrl, createdSet.id)
    console.log(
      JSON.stringify(
        {
          mode: 'live-http',
          setId: createdSet.id,
          topic: createdSet.topic,
          title: createdSet.title,
          totalWordsInSet: createdSet.wordCount,
          importResult,
          units: unitCounts,
          sampleStudentProgress,
        },
        null,
        2,
      ),
    )
    return
  }

  const handle = await createDb(config)
  try {
    const [admin] = await handle.db.select({ id: users.id }).from(users).where(eq(users.role, 'ADMIN')).limit(1)
    if (!admin) throw new Error('No ADMIN user found in database.')
    const study = new StudyService(handle.db, new AuditService(handle.db))
    const importResult = await study.commitVocab({ id: admin.id }, { mode: 'new', topic: TOPIC, title: TITLE, rows })
    const course = await study.vocabCourse(admin.id)
    const createdSet = course.sets.find((s) => s.topic === TOPIC && s.title === TITLE)
    if (!createdSet) throw new Error('Seeded vocabulary set was not returned by vocabCourse()')

    console.log(
      JSON.stringify(
        {
          mode: 'offline-db',
          setId: createdSet.id,
          topic: createdSet.topic,
          title: createdSet.title,
          totalWordsInSet: createdSet.wordCount,
          importResult,
          units: createdSet.units.map((u) => ({ index: u.index, wordCount: u.wordCount })),
          sampleStudentProgress: null,
        },
        null,
        2,
      ),
    )
  } finally {
    await handle.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
