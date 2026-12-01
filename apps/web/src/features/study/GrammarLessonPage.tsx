import { Button, buttonClasses } from '@/components/ui/Button'
import { Badge, Card } from '@/components/ui/Primitives'
import { PageLoading } from '@/components/ui/LoadingScreen'
import { QueryErrorRedirect } from '@/features/errors/ErrorPages'
import { Link, useParams } from 'react-router-dom'
import { useGrammarLesson, useGrammarProgress } from './study.queries'
import { StudyBackdropToggle } from './StudyBackdropToggle'

export function GrammarLessonPage() {
  const { topicId } = useParams()
  const lesson = useGrammarLesson(topicId)
  const progress = useGrammarProgress()

  if (lesson.isPending) return <PageLoading message="Đang tải chuyên đề…" />
  if (lesson.error || !lesson.data) return <QueryErrorRedirect error={lesson.error} />
  const topic = lesson.data

  return (
    <div className="space-y-6">
      <p className="text-xs text-ink-soft">Học tập / Ngữ pháp</p>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge tone={topic.completed ? 'olive' : 'gold'}>{topic.completed ? 'Đã học' : 'Chuyên đề'}</Badge>
          <h1 className="serif mt-3 max-w-[28ch] text-3xl font-bold sm:text-4xl">{topic.title}</h1>
          <p className="mt-2 max-w-[68ch] text-sm leading-6 text-ink-soft">{topic.summary}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StudyBackdropToggle />
          <Link to="/study" className={buttonClasses('ghost')}>
            Về mục học tập
          </Link>
        </div>
      </div>
      <Card className="p-6">
        <h2 className="serif text-2xl font-bold">Nội dung</h2>
        <p className="mt-4 max-w-[68ch] text-base leading-[1.72] whitespace-pre-line text-ink">{topic.body}</p>
        {topic.pdf ? (
          <div className="mt-6">
            <h3 className="font-semibold">Tài liệu PDF</h3>
            <p className="mt-1 text-sm text-ink-soft">{topic.pdf.filename}</p>
            <a className={buttonClasses('gold', 'mt-3')} href={`/api/v1/study/grammar/${topic.id}/pdf`} target="_blank" rel="noreferrer">
              Mở tài liệu PDF
            </a>
            <iframe title={topic.pdf.filename} src={`/api/v1/study/grammar/${topic.id}/pdf`} className="mt-4 hidden h-[70vh] w-full rounded-xl border border-ink/10 bg-cream md:block" />
          </div>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          <Button disabled={progress.isPending} onClick={() => progress.mutate({ id: topic.id, completed: !topic.completed })}>
            {topic.completed ? 'Bỏ đánh dấu đã học' : 'Đánh dấu đã học'}
          </Button>
          <Link to="/practice/reading" className={buttonClasses('navy')}>
            Luyện Part 5–7
          </Link>
        </div>
      </Card>
    </div>
  )
}
