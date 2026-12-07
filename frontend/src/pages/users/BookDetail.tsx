import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import UserLayout from '../../components/layout/UserLayout'
import { Heart, Eye, BookOpen, ChevronLeft, Loader2 } from 'lucide-react'
import api from '../../api/axios'
import './UserPages.css'
import { useTranslation } from 'react-i18next'
import { useToastContext } from '../../context/ToastContext'
import { translateCategory } from '../../utils/categoryHelper'
import { useSidebarState } from '../../hooks/useSidebarState'
import { useDocumentMeta } from '../../hooks/useDocumentMeta'
import { BookDetailSkeleton } from '../../components/ui/Skeleton'
import { imageUrl, imageSrcSet } from '../../utils/image'

import type { BookDetail, ChapterSummary } from '@shared/api-types'

type Chapter = ChapterSummary
type BookDetailData = BookDetail

export default function BookDetail() {
    const { id } = useParams()
    const navigate = useNavigate()
    const [book, setBook] = useState<BookDetailData | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const { t } = useTranslation()
    const { toast } = useToastContext()
    const { sidebarClass } = useSidebarState()

    // Catat kunjungan sekali saat halaman buku dibuka (Quest 28) — tidak
    // ditunggu dan tidak memblokir render.
    useEffect(() => {
        if (!id) return
        void api.post(`/books/${id}/view`).catch(() => {})
    }, [id])

    // Meta dokumen mengikuti data buku (Quest 27 tahap A)
    useDocumentMeta({
        title: book ? `${book.title} — ${book.author}` : undefined,
        description: book?.description || undefined,
        image: book?.cover || undefined,
        type: 'book',
    })

    // NOTE: Fetch full book details whenever the route parameter changes
    useEffect(() => {
        const fetchBookDetail = async () => {
            try {
                setLoading(true)
                const res = await api.get(`/books/${id}`)
                setBook(res.data.data)
            } catch (err: any) {
                console.error('Failed to fetch book detail:', err)
                setError(t('bookDetail.errorBook'))
            } finally {
                setLoading(false)
            }
        }
        fetchBookDetail()
    }, [id])

    // Add wallpaper class on mount
    useEffect(() => {
        document.body.classList.add('home-wallpaper-active')
        return () => {
            document.body.classList.remove('home-wallpaper-active')
        }
    }, [])

    if (loading) {
        return (
            <UserLayout>
                <div className="user-page-container">
                    <BookDetailSkeleton />
                </div>
            </UserLayout>
        )
    }

    if (error || !book) {
        return (
            <UserLayout>
                <div className="empty-state">
                    <p>{error || t('bookDetail.errorBook')}</p>
                    <button onClick={() => navigate(-1)} className="back-btn">{t('bookDetail.back')}</button>
                </div>
            </UserLayout>
        )
    }

    // Sumber tunggal progress: library.lastChapterRead (backend), bukan derivasi isRead per chapter
    const continueFrom = book.lastChapterRead ?? null

    const HandleReadNow = async () => {
        try {
            await api.post('/library', { bookId: book.id, status: 'READING' })
        } catch (err) {
            console.error('Failed to update library status:', err)
            toast.error(t('bookDetail.errorFav'))
        }

        const targetNumber = continueFrom ?? book.chapters[0]?.number ?? null
        if (targetNumber) {
            navigate(`/read/${book.id}/chapter/${targetNumber}`)
        } else {
            toast.error(t('bookDetail.errorChapterLoad'))
        }
    }

    // toggle Like — optimistic: UI berubah dulu, server jadi konfirmasi (Quest 15)
    const handleLike = async () => {
        const snapshot = book
        const nextLiked = !book.isLiked
        setBook({
            ...book,
            isLiked: nextLiked,
            likeCount: Math.max(0, book.likeCount + (nextLiked ? 1 : -1)),
        })

        try {
            const res = await api.post(`/books/${book.id}/like`)
            const { liked } = res.data.data
            // Rekonsiliasi dengan nilai sebenarnya dari server
            if (liked !== nextLiked) {
                setBook(prev => (prev ? { ...prev, isLiked: liked } : prev))
            }
        } catch (err) {
            console.error('Failed to toggle like:', err)
            setBook(snapshot) // rollback
            toast.error(t('bookDetail.errorFavToggle'))
        }
    }

    //klik chapter langsung
    const HandleChapterClick = (chapterNumber: number) => {
        navigate(`/read/${book.id}/chapter/${chapterNumber}`)
    }
    return (
        <UserLayout>
            <div className={`user-page-container ${sidebarClass}`}>
            {/* tombol kembali */}
            <button onClick={() => navigate(-1)} className='back-btn'>
                <ChevronLeft size={20} />
                {t('bookDetail.back')}
            </button>

            {/*detail buku */}
            <div className='book-detail-wrapper'>
                {/* cover + info */}
                <div className='book-detail-top'>
                    <div className='book-detail-cover'>
                        {book.cover ? (
                            <img
                                src={imageUrl(book.cover, { w: 420 }) ?? undefined}
                                srcSet={imageSrcSet(book.cover, [220, 320, 420, 640])}
                                sizes="(max-width: 640px) 140px, 220px"
                                alt={book.title}
                                width={220}
                                height={330}
                                loading="eager"
                                fetchPriority="high"
                                decoding="async"
                            />
                        ) : (
                            <div className="book-cover-placeholder-large">{book.title[0]}</div>
                        )}
                    </div>
                    <div className='book-detail-info'>
                        <span className='book-category-badge'>{translateCategory(book.category)}</span>
                        <h1 className='book-detail-title'>{book.title}</h1>
                        <p className='book-detail-author'>{t('bookDetail.author')} : {book.author}</p>

                        {/* stats: Likes & view */}
                        <div className='book-stats'>
                            <div className='stats-items'>
                                <Heart size={18} fill={book.isLiked ? 'var(--pink-500)' : 'none'} color="var(--pink-500)" />
                                <span>{book.likeCount.toLocaleString(t('lang'))} {t('bookDetail.like')} </span>
                            </div>
                            <div className='stats-items'>
                                <Eye size={18} />
                                <span>{book.viewCount.toLocaleString(t('lang'))} {t('bookDetail.views')} </span>
                            </div>
                        </div>
                        <p className='book-description'>{book.description || t('bookDetail.noDescription')}</p>

                        {/* tombol aksi */}
                        <div className='book-action-btns'>
                            <button className='btn-read-now' onClick={HandleReadNow}>
                                <BookOpen size={18} /> {continueFrom ? `${t('bookDetail.continueReading')} ${continueFrom}` : t('bookDetail.startReading')}
                            </button>

                            <button
                                className={`btn-like ${book.isLiked ? 'liked' : ''}`}
                                onClick={handleLike}
                            >
                                <Heart
                                    size={18}
                                    fill={book.isLiked ? 'white' : 'none'}
                                />
                                {book.isLiked ? t('bookDetail.liked') : t('bookDetail.like')}
                            </button>
                        </div>
                    </div>
                </div>

                {/* daftar chapter */}
                <div className='chapter-selection'>
                    <h2>{t('bookDetail.chapters list')}</h2>
                    <div className='chapter-list'>
                        {book.chapters.map((chapter) => (
                            <button
                                key={chapter.id}
                                className={`chapter-item ${chapter.isRead ? 'chapter-read' : ''}`}
                                onClick={() => HandleChapterClick(chapter.number)}
                            >
                                <div className='chapter-left'>
                                    <span className='chapter-number'> {t('bookDetail.chapters')} {chapter.number} </span>
                                    <span className='chapter-title'>{chapter.title}</span>
                                </div>
                                {chapter.isRead && (
                                    <span className='chapter-read-badge'> {t('bookDetail.read')} </span>
                                )}
                            </button>
                        ))}
                    </div>
                </div>

            </div>
            </div>
        </UserLayout>
    )
}