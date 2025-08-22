'use client';

import { useState, useEffect } from 'react';
import { 
  Reply, 
  ReplyAll, 
  Forward, 
  Star, 
  Archive, 
  Trash2, 
  MoreVertical,
  Download,
  Flag,
  Clock,
  User,
  Paperclip,
  ArrowLeft,
  Shield,
  AlertTriangle,
  X
} from 'lucide-react';
import { Email, emailAPI } from '@/lib/api';
import { toast } from 'react-hot-toast';
import ComposeEmail from './ComposeEmail';

interface EmailViewerProps {
  email: Email;
  onClose: () => void;
  onAction?: (action: string, email: Email) => void;
  onEmailUpdate?: (email: Email) => void;
  onDelete?: (emailId: string) => void;
}

type ComposeMode = 'reply' | 'reply-all' | 'forward' | null;

export default function EmailViewer({ email, onClose, onAction, onEmailUpdate, onDelete }: EmailViewerProps) {
  const [showActions, setShowActions] = useState(false);
  const [composeMode, setComposeMode] = useState<ComposeMode>(null);
  const [emailThread, setEmailThread] = useState<Email[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Load email thread if available
    if (email.threadId) {
      loadEmailThread();
    }
    
    // Mark as read if not already
    if (!email.isRead) {
      markAsRead();
    }
  }, [email.id]);

  const loadEmailThread = async () => {
    try {
      const thread = await emailAPI.getEmailThread(email.id);
      setEmailThread(thread);
    } catch (error) {
      console.error('Failed to load email thread:', error);
    }
  };

  const markAsRead = async () => {
    try {
      await emailAPI.markAsRead([email.id], true);
      onEmailUpdate({ ...email, isRead: true });
    } catch (error) {
      console.error('Failed to mark as read:', error);
    }
  };

  const toggleStar = async () => {
    try {
      setLoading(true);
      await emailAPI.toggleStar([email.id], !email.isStarred);
      onEmailUpdate({ ...email, isStarred: !email.isStarred });
      toast.success(email.isStarred ? 'Removed star' : 'Added star');
    } catch (error) {
      toast.error('Failed to update star');
    } finally {
      setLoading(false);
    }
  };

  const toggleImportant = async () => {
    try {
      setLoading(true);
      await emailAPI.toggleImportant([email.id], !email.isImportant);
      onEmailUpdate({ ...email, isImportant: !email.isImportant });
      toast.success(email.isImportant ? 'Marked as not important' : 'Marked as important');
    } catch (error) {
      toast.error('Failed to update importance');
    } finally {
      setLoading(false);
    }
  };

  const archiveEmail = async () => {
    try {
      setLoading(true);
      await emailAPI.archiveEmails([email.id]);
      toast.success('Email archived');
      onClose();
    } catch (error) {
      toast.error('Failed to archive email');
    } finally {
      setLoading(false);
    }
  };

  const deleteEmail = async () => {
    if (onAction) {
      onAction('delete', email);
      return;
    }

    try {
      setLoading(true);
      await emailAPI.deleteEmail(email.id);
      toast.success('Email moved to trash');
      if (onDelete) onDelete(email.id);
      onClose();
    } catch (error) {
      toast.error('Failed to delete email');
    } finally {
      setLoading(false);
    }
  };

  const reportSpam = async () => {
    try {
      setLoading(true);
      await emailAPI.reportSpam([email.id]);
      toast.success('Email reported as spam');
      onClose();
    } catch (error) {
      toast.error('Failed to report spam');
    } finally {
      setLoading(false);
    }
  };

  const getReplyData = () => {
    const replySubject = email.subject.startsWith('Re: ') ? email.subject : `Re: ${email.subject}`;
    return {
      to: [email.from],
      subject: replySubject,
      body: `\n\n--- Original Message ---\nFrom: ${email.from}\nDate: ${new Date(email.createdAt).toLocaleString()}\nSubject: ${email.subject}\n\n${email.body}`,
      inReplyTo: email.id,
    };
  };

  const getReplyAllData = () => {
    const replySubject = email.subject.startsWith('Re: ') ? email.subject : `Re: ${email.subject}`;
    const allRecipients = [email.from, ...(email.to || []), ...(email.cc || [])];
    const uniqueRecipients = Array.from(new Set(allRecipients));
    
    return {
      to: uniqueRecipients,
      subject: replySubject,
      body: `\n\n--- Original Message ---\nFrom: ${email.from}\nDate: ${new Date(email.createdAt).toLocaleString()}\nSubject: ${email.subject}\n\n${email.body}`,
      inReplyTo: email.id,
    };
  };

  const getForwardData = () => {
    const forwardSubject = email.subject.startsWith('Fwd: ') ? email.subject : `Fwd: ${email.subject}`;
    return {
      to: [],
      subject: forwardSubject,
      body: `\n\n--- Forwarded Message ---\nFrom: ${email.from}\nTo: ${email.to?.join(', ')}\nDate: ${new Date(email.createdAt).toLocaleString()}\nSubject: ${email.subject}\n\n${email.body}`,
      attachments: email.attachments,
    };
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - date.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 1) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } else if (diffDays <= 7) {
      return date.toLocaleDateString([], { weekday: 'short' });
    } else {
      return date.toLocaleDateString();
    }
  };

  if (composeMode) {
    const composeData = composeMode === 'reply' ? getReplyData() :
                      composeMode === 'reply-all' ? getReplyAllData() :
                      getForwardData();

    return (
      <ComposeEmail
        isOpen={true}
        onClose={() => setComposeMode(null)}
        initialData={composeData}
        mode={composeMode}
      />
    );
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="bg-gray-50 border-b px-6 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-semibold text-gray-900 truncate">
              {email.subject}
            </h2>
          </div>
          
          {/* Action Buttons */}
          <div className="flex items-center space-x-2">
            <button
              onClick={() => {
                if (onAction) {
                  onAction('reply', email);
                } else {
                  setComposeMode('reply');
                }
              }}
              className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
              title="Reply"
            >
              <Reply className="w-5 h-5" />
            </button>
            <button
              onClick={() => {
                if (onAction) {
                  onAction('replyAll', email);
                } else {
                  setComposeMode('reply-all');
                }
              }}
              className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
              title="Reply All"
            >
              <ReplyAll className="w-5 h-5" />
            </button>
            <button
              onClick={() => {
                if (onAction) {
                  onAction('forward', email);
                } else {
                  setComposeMode('forward');
                }
              }}
              className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
              title="Forward"
            >
              <Forward className="w-5 h-5" />
            </button>
            <button
              onClick={toggleStar}
              className={`p-2 rounded-lg transition-colors ${
                email.isStarred 
                  ? 'text-yellow-500 hover:bg-yellow-50' 
                  : 'hover:bg-gray-200'
              }`}
              title={email.isStarred ? 'Remove star' : 'Add star'}
              disabled={loading}
            >
              <Star className={`w-5 h-5 ${email.isStarred ? 'fill-current' : ''}`} />
            </button>
            <button
              onClick={toggleImportant}
              className={`p-2 rounded-lg transition-colors ${
                email.isImportant 
                  ? 'text-red-500 hover:bg-red-50' 
                  : 'hover:bg-gray-200'
              }`}
              title={email.isImportant ? 'Mark as not important' : 'Mark as important'}
              disabled={loading}
            >
              <Flag className={`w-5 h-5 ${email.isImportant ? 'fill-current' : ''}`} />
            </button>
            <button
              onClick={archiveEmail}
              className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
              title="Archive"
              disabled={loading}
            >
              <Archive className="w-5 h-5" />
            </button>
            <button
              onClick={deleteEmail}
              className="p-2 hover:bg-red-100 text-red-600 rounded-lg transition-colors"
              title="Delete"
              disabled={loading}
            >
              <Trash2 className="w-5 h-5" />
            </button>
            
            {/* More Actions */}
            <div className="relative">
              <button
                onClick={() => setShowActions(!showActions)}
                className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
              >
                <MoreVertical className="w-5 h-5" />
              </button>
              
              {showActions && (
                <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-200 rounded-lg shadow-lg z-10">
                  <button
                    onClick={reportSpam}
                    className="w-full px-4 py-2 text-left hover:bg-gray-50 flex items-center space-x-2"
                  >
                    <Shield className="w-4 h-4" />
                    <span>Report Spam</span>
                  </button>
                  <button
                    onClick={() => {/* Add label functionality */}}
                    className="w-full px-4 py-2 text-left hover:bg-gray-50 flex items-center space-x-2"
                  >
                    <Flag className="w-4 h-4" />
                    <span>Add Label</span>
                  </button>
                  <button
                    onClick={() => {/* Add snooze functionality */}}
                    className="w-full px-4 py-2 text-left hover:bg-gray-50 flex items-center space-x-2"
                  >
                    <Clock className="w-4 h-4" />
                    <span>Snooze</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Email Content */}
        <div className="flex-1 overflow-y-auto">
          {/* Email Header Info */}
          <div className="p-6 border-b">
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-blue-500 rounded-full flex items-center justify-center text-white font-semibold">
                  {email.from.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="font-semibold text-gray-900">{email.from}</div>
                  <div className="text-sm text-gray-600">
                    to {email.to?.join(', ')}
                    {email.cc && email.cc.length > 0 && (
                      <span>, cc {email.cc.join(', ')}</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="text-sm text-gray-500">
                {formatDate(email.createdAt)}
              </div>
            </div>

            {/* Attachments */}
            {email.attachments && email.attachments.length > 0 && (
              <div className="mb-4">
                <div className="flex items-center space-x-2 mb-2">
                  <Paperclip className="w-4 h-4" />
                  <span className="text-sm font-medium">
                    {email.attachments.length} attachment{email.attachments.length > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="space-y-2">
                  {email.attachments.map((attachment) => (
                    <div
                      key={attachment.id}
                      className="flex items-center justify-between p-2 bg-gray-50 rounded"
                    >
                      <div className="flex items-center space-x-2">
                        <Paperclip className="w-4 h-4" />
                        <span className="text-sm">{attachment.filename}</span>
                        <span className="text-xs text-gray-500">
                          ({(attachment.size / 1024).toFixed(1)} KB)
                        </span>
                      </div>
                      <button
                        onClick={() => window.open(attachment.url, '_blank')}
                        className="p-1 hover:bg-gray-200 rounded"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Email Body */}
          <div className="p-6">
            <div 
              className="prose max-w-none"
              dangerouslySetInnerHTML={{ __html: email.body }}
            />
          </div>

          {/* Email Thread */}
          {emailThread.length > 1 && (
            <div className="p-6 border-t">
              <h3 className="font-semibold mb-4">Conversation ({emailThread.length})</h3>
              <div className="space-y-4">
                {emailThread.slice(0, -1).map((threadEmail) => (
                  <div
                    key={threadEmail.id}
                    className="border rounded-lg p-4 bg-gray-50"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center space-x-2">
                        <div className="w-6 h-6 bg-gray-400 rounded-full flex items-center justify-center text-white text-xs">
                          {threadEmail.from.charAt(0).toUpperCase()}
                        </div>
                        <span className="font-medium text-sm">{threadEmail.from}</span>
                      </div>
                      <span className="text-xs text-gray-500">
                        {formatDate(threadEmail.createdAt)}
                      </span>
                    </div>
                    <div 
                      className="text-sm text-gray-700 line-clamp-3"
                      dangerouslySetInnerHTML={{ __html: threadEmail.body.substring(0, 200) + '...' }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
