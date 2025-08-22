'use client';

import { useState, useRef, useEffect } from 'react';
import { 
  X, 
  Send, 
  Paperclip, 
  Bold, 
  Italic, 
  Underline, 
  Link, 
  Image, 
  Smile, 
  Minus,
  Maximize2,
  Save,
  Eye,
  EyeOff,
  Type,
  Palette,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  Hash,
  Check,
  Clock
} from 'lucide-react';
import { emailAPI, uploadAPI, ComposeEmailData } from '@/lib/api';
import { toast } from 'react-hot-toast';
import { useSocket } from './NotificationService';

interface ComposeEmailProps {
  isOpen: boolean;
  onClose: () => void;
  onSent?: () => void;
  initialData?: Partial<ComposeEmailData>;
  mode?: 'compose' | 'reply' | 'reply-all' | 'forward';
  draft?: boolean;
}

export default function ComposeEmail({ 
  isOpen, 
  onClose, 
  onSent, 
  initialData,
  mode = 'compose',
  draft = false 
}: ComposeEmailProps) {
  const { sendNotification } = useSocket();
  const [formData, setFormData] = useState({
    to: initialData?.to?.join(', ') || '',
    cc: initialData?.cc?.join(', ') || '',
    bcc: initialData?.bcc?.join(', ') || '',
    subject: initialData?.subject || '',
    body: initialData?.body || '',
  });
  const [attachments, setAttachments] = useState<File[]>([]);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [showCc, setShowCc] = useState(!!initialData?.cc?.length);
  const [showBcc, setShowBcc] = useState(!!initialData?.bcc?.length);
  const [isRichEditor, setIsRichEditor] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [wordCount, setWordCount] = useState(0);
  const [emailSuggestions, setEmailSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [validationErrors, setValidationErrors] = useState<{[key: string]: string}>({});
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-save draft functionality
  useEffect(() => {
    if (!draft) return;
    
    // Mark as having unsaved changes when form data changes
    setHasUnsavedChanges(true);
    
    const autoSave = setInterval(() => {
      if (hasUnsavedChanges && (formData.subject.trim() || formData.body.trim())) {
        saveDraft();
      }
    }, 30000); // Auto-save every 30 seconds

    return () => clearInterval(autoSave);
  }, [formData, attachments]);

  // Word count tracking
  useEffect(() => {
    const text = formData.body.replace(/<[^>]*>/g, ''); // Strip HTML tags
    const words = text.trim().split(/\s+/).filter(word => word.length > 0);
    setWordCount(words.length);
  }, [formData.body]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        saveDraft();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!isSending && formData.to.trim() && Object.keys(validationErrors).length === 0) {
          handleSend();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [formData, validationErrors, isSending]);

  if (!isOpen) return null;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });

    // Send typing indicator for email body changes
    if (name === 'body' && formData.to.trim()) {
      const recipients = formData.to.split(',')
        .map(email => email.trim())
        .filter(email => email.includes('@'));
      
      if (recipients.length > 0) {
        sendNotification('compose:typing', { to: recipients });
      }
    }

    // Real-time validation
    setValidationErrors(prev => {
      const newErrors = { ...prev };
      
      if (name === 'to' && value) {
        const emails = value.split(',').map(email => email.trim()).filter(Boolean);
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const invalidEmails = emails.filter(email => !emailRegex.test(email));
        
        if (invalidEmails.length > 0) {
          newErrors.to = `Invalid email(s): ${invalidEmails.join(', ')}`;
        } else {
          delete newErrors.to;
        }
      }
      
      if (name === 'subject' && !value.trim()) {
        newErrors.subject = 'Subject is required';
      } else if (name === 'subject') {
        delete newErrors.subject;
      }
      
      return newErrors;
    });

    // Email suggestions (mock data - replace with actual contact API)
    if (name === 'to' && value.includes('@')) {
      const commonDomains = ['gmail.com', 'outlook.com', 'yahoo.com', 'supersplax.com'];
      const lastEmail = value.split(',').pop()?.trim() || '';
      if (lastEmail.includes('@') && !lastEmail.includes('.')) {
        const suggestions = commonDomains.map(domain => {
          const localPart = lastEmail.split('@')[0];
          return `${localPart}@${domain}`;
        });
        setEmailSuggestions(suggestions);
        setShowSuggestions(true);
      } else {
        setShowSuggestions(false);
      }
    }
  };

  const handleBodyChange = (e: React.FormEvent<HTMLDivElement>) => {
    setFormData({
      ...formData,
      body: e.currentTarget.innerHTML,
    });
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setFormData({
      ...formData,
      body: e.target.value,
    });
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    
    // Validate file size (max 10MB per file)
    const oversizedFiles = files.filter(file => file.size > 10 * 1024 * 1024);
    if (oversizedFiles.length > 0) {
      toast.error(`Some files are too large. Maximum size is 10MB per file.`);
      return;
    }

    setAttachments(prev => [...prev, ...files]);
    toast.success(`${files.length} file(s) attached`);
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const saveDraft = async () => {
    if (!formData.subject.trim() && !formData.body.trim()) return;
    
    setIsAutoSaving(true);
    setIsSavingDraft(true);
    try {
      // TODO: Implement draft saving API
      // For now, simulate API call
      await new Promise(resolve => setTimeout(resolve, 500));
      
      setLastSaved(new Date());
      setHasUnsavedChanges(false);
      toast.success('Draft saved');
    } catch (error) {
      toast.error('Failed to save draft');
    } finally {
      setIsSavingDraft(false);
      setIsAutoSaving(false);
    }
  };

  const handleSend = async () => {
    // Validation
    if (!formData.to.trim()) {
      toast.error('Please enter a recipient');
      return;
    }

    if (!formData.subject.trim()) {
      toast.error('Please enter a subject');
      return;
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const toEmails = formData.to.split(',').map(email => email.trim()).filter(Boolean);
    const invalidEmails = toEmails.filter(email => !emailRegex.test(email));
    
    if (invalidEmails.length > 0) {
      toast.error(`Invalid email address(es): ${invalidEmails.join(', ')}`);
      return;
    }

    setIsSending(true);

    try {
      // Upload attachments first if any
      const uploadedAttachments = attachments.length > 0 
        ? await Promise.all(attachments.map(file => uploadAPI.uploadFile(file)))
        : [];

      const emailData: ComposeEmailData = {
        to: toEmails,
        cc: formData.cc ? formData.cc.split(',').map(email => email.trim()).filter(Boolean) : undefined,
        bcc: formData.bcc ? formData.bcc.split(',').map(email => email.trim()).filter(Boolean) : undefined,
        subject: formData.subject,
        body: formData.body || 'This email has no content.',
        // Note: File attachments will be handled by the backend
      };

      await emailAPI.sendEmail(emailData);
      
      toast.success('Email sent successfully!');
      onSent?.();
      onClose();
      
      // Reset form
      setFormData({ to: '', cc: '', bcc: '', subject: '', body: '' });
      setAttachments([]);
    } catch (error: any) {
      toast.error(error.message || 'Failed to send email');
    } finally {
      setIsSending(false);
    }
  };

  const handleFormatText = (command: string, value?: string) => {
    if (!isRichEditor) return;
    document.execCommand(command, false, value);
    editorRef.current?.focus();
  };

  const insertTemplate = (template: string) => {
    const templates = {
      greeting: "Hello [Name],\n\nI hope this email finds you well.\n\n",
      closing: "\n\nBest regards,\n[Your Name]",
      meeting: "Hi [Name],\n\nI would like to schedule a meeting to discuss [Topic]. \n\nPlease let me know your availability.\n\nThank you,\n[Your Name]",
    };
    
    setFormData(prev => ({
      ...prev,
      body: prev.body + templates[template as keyof typeof templates]
    }));
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSend();
      } else if (e.key === 's') {
        e.preventDefault();
        saveDraft();
      }
    }
  };

  const getContainerSize = () => {
    if (isMaximized) return 'fixed inset-4 z-50';
    if (isMinimized) return 'w-80 h-12';
    return 'w-[650px] h-[700px]';
  };

  const getTotalAttachmentSize = () => {
    const totalBytes = attachments.reduce((sum, file) => sum + file.size, 0);
    return (totalBytes / (1024 * 1024)).toFixed(1); // Convert to MB
  };

  return (
    <div className={`${isMaximized ? '' : 'fixed inset-0 z-50 flex items-end justify-end p-4 pointer-events-none'}`}>
      <div 
        className={`bg-white rounded-lg shadow-2xl border border-gray-200 pointer-events-auto transition-all duration-300 ${getContainerSize()}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-200 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-t-lg">
          <div className="flex items-center space-x-3">
            <h3 className="font-semibold text-gray-900">
              {mode === 'reply' || mode === 'reply-all' 
                ? `Reply to ${initialData?.originalEmail?.from || 'Email'}` 
                : mode === 'forward' 
                ? `Forward: ${initialData?.originalEmail?.subject || 'Email'}`
                : 'New Message'}
            </h3>
            {draft && (
              <span className="px-2 py-1 bg-yellow-100 text-yellow-800 text-xs rounded-full">
                Draft
              </span>
            )}
            <div className="flex items-center space-x-2 text-xs">
              {isAutoSaving ? (
                <span className="flex items-center text-blue-600">
                  <div className="animate-spin rounded-full h-3 w-3 border-b border-blue-600 mr-1"></div>
                  Auto-saving...
                </span>
              ) : lastSaved ? (
                <span className="text-green-600 flex items-center">
                  <Check className="h-3 w-3 mr-1" />
                  Saved {lastSaved.toLocaleTimeString()}
                </span>
              ) : hasUnsavedChanges ? (
                <span className="text-amber-600 flex items-center">
                  <Clock className="h-3 w-3 mr-1" />
                  Unsaved changes
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={saveDraft}
              className="p-1 text-gray-500 hover:text-gray-700 tooltip"
              title="Save Draft (Ctrl+S)"
            >
              <Save className="h-4 w-4" />
            </button>
            <button
              onClick={() => setIsMaximized(!isMaximized)}
              className="p-1 text-gray-500 hover:text-gray-700"
              title="Maximize"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              onClick={() => setIsMinimized(!isMinimized)}
              className="p-1 text-gray-500 hover:text-gray-700"
              title="Minimize"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1 text-gray-500 hover:text-gray-700"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!isMinimized && (
          <>
            {/* Recipients */}
            <div className="p-4 space-y-3 border-b border-gray-200 bg-gray-50">
              <div className="flex items-center space-x-2">
                <label className="text-sm font-medium text-gray-700 w-12">To:</label>
                <div className="flex-1 relative">
                  <input
                    type="email"
                    name="to"
                    value={formData.to}
                    onChange={handleInputChange}
                    placeholder="Recipients (comma separated)"
                    className={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      validationErrors.to ? 'border-red-300 focus:border-red-500' : 'border-gray-300 focus:border-blue-500'
                    }`}
                    multiple
                  />
                  {validationErrors.to && (
                    <div className="mt-1 text-xs text-red-600 relative z-10">
                      {validationErrors.to}
                    </div>
                  )}
                  {showSuggestions && emailSuggestions.length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-300 rounded-md shadow-lg z-10">
                      {emailSuggestions.map((suggestion, index) => (
                        <button
                          key={index}
                          onClick={() => {
                            const emails = formData.to.split(',');
                            emails[emails.length - 1] = suggestion;
                            setFormData(prev => ({ ...prev, to: emails.join(', ') }));
                            setShowSuggestions(false);
                          }}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 focus:bg-blue-50"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex space-x-2">
                  {!showCc && (
                    <button
                      onClick={() => setShowCc(true)}
                      className="text-xs text-blue-600 hover:text-blue-700 px-2 py-1 rounded"
                    >
                      Cc
                    </button>
                  )}
                  {!showBcc && (
                    <button
                      onClick={() => setShowBcc(true)}
                      className="text-xs text-blue-600 hover:text-blue-700 px-2 py-1 rounded"
                    >
                      Bcc
                    </button>
                  )}
                </div>
              </div>

              {showCc && (
                <div className="flex items-center space-x-2">
                  <label className="text-sm font-medium text-gray-700 w-12">Cc:</label>
                  <input
                    type="email"
                    name="cc"
                    value={formData.cc}
                    onChange={handleInputChange}
                    placeholder="Cc recipients"
                    className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    onClick={() => {setShowCc(false); setFormData(prev => ({...prev, cc: ''}));}}
                    className="text-xs text-gray-500 hover:text-gray-700 p-1"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              {showBcc && (
                <div className="flex items-center space-x-2">
                  <label className="text-sm font-medium text-gray-700 w-12">Bcc:</label>
                  <input
                    type="email"
                    name="bcc"
                    value={formData.bcc}
                    onChange={handleInputChange}
                    placeholder="Bcc recipients"
                    className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    onClick={() => {setShowBcc(false); setFormData(prev => ({...prev, bcc: ''}));}}
                    className="text-xs text-gray-500 hover:text-gray-700 p-1"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              <div className="flex items-center space-x-2">
                <label className="text-sm font-medium text-gray-700 w-12">Subject:</label>
                <div className="flex-1 relative">
                  <input
                    type="text"
                    name="subject"
                    value={formData.subject}
                    onChange={handleInputChange}
                    placeholder="Email subject"
                    className={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                      validationErrors.subject ? 'border-red-300 focus:border-red-500 focus:ring-red-200' : 'border-gray-300 focus:border-blue-500 focus:ring-blue-200'
                    }`}
                  />
                  {validationErrors.subject && (
                    <div className="mt-1 text-xs text-red-600 relative z-10">
                      {validationErrors.subject}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Enhanced Formatting Toolbar */}
            <div className="flex items-center justify-between p-2 border-b border-gray-200 bg-gray-50">
              <div className="flex items-center space-x-1">
                <div className="flex items-center space-x-1 border-r border-gray-300 pr-2">
                  <button
                    onClick={() => setIsRichEditor(!isRichEditor)}
                    className={`p-1 rounded ${isRichEditor ? 'bg-blue-100 text-blue-600' : 'text-gray-600 hover:bg-gray-200'}`}
                    title="Toggle Rich/Plain Text"
                  >
                    <Type className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setShowPreview(!showPreview)}
                    className={`p-1 rounded ${showPreview ? 'bg-blue-100 text-blue-600' : 'text-gray-600 hover:bg-gray-200'}`}
                    title="Preview"
                  >
                    {showPreview ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {isRichEditor && !showPreview && (
                  <>
                    <button
                      onClick={() => handleFormatText('bold')}
                      className="p-1 text-gray-600 hover:bg-gray-200 rounded"
                      title="Bold"
                    >
                      <Bold className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleFormatText('italic')}
                      className="p-1 text-gray-600 hover:bg-gray-200 rounded"
                      title="Italic"
                    >
                      <Italic className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleFormatText('underline')}
                      className="p-1 text-gray-600 hover:bg-gray-200 rounded"
                      title="Underline"
                    >
                      <Underline className="h-4 w-4" />
                    </button>
                    <div className="w-px h-4 bg-gray-300" />
                    <button
                      onClick={() => handleFormatText('justifyLeft')}
                      className="p-1 text-gray-600 hover:bg-gray-200 rounded"
                      title="Align Left"
                    >
                      <AlignLeft className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleFormatText('justifyCenter')}
                      className="p-1 text-gray-600 hover:bg-gray-200 rounded"
                      title="Align Center"
                    >
                      <AlignCenter className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleFormatText('justifyRight')}
                      className="p-1 text-gray-600 hover:bg-gray-200 rounded"
                      title="Align Right"
                    >
                      <AlignRight className="h-4 w-4" />
                    </button>
                    <div className="w-px h-4 bg-gray-300" />
                    <button
                      onClick={() => handleFormatText('insertUnorderedList')}
                      className="p-1 text-gray-600 hover:bg-gray-200 rounded"
                      title="Bullet List"
                    >
                      <List className="h-4 w-4" />
                    </button>
                  </>
                )}

                <div className="w-px h-4 bg-gray-300" />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="p-1 text-gray-600 hover:bg-gray-200 rounded"
                  title="Attach File"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={handleFileSelect}
                  className="hidden"
                />

                {/* Quick Templates */}
                <div className="ml-2">
                  <select
                    onChange={(e) => e.target.value && insertTemplate(e.target.value)}
                    className="text-xs border border-gray-300 rounded px-2 py-1"
                    defaultValue=""
                  >
                    <option value="">Templates</option>
                    <option value="greeting">Greeting</option>
                    <option value="closing">Closing</option>
                    <option value="meeting">Meeting Request</option>
                  </select>
                </div>
              </div>

              <div className="text-xs text-gray-500 flex items-center space-x-4">
                <span>{wordCount} words</span>
                <span>{formData.body.length} characters</span>
                {attachments.length > 0 && (
                  <span className="text-blue-600">{attachments.length} attachment(s)</span>
                )}
                {Object.keys(validationErrors).length > 0 && (
                  <span className="text-red-600">⚠ {Object.keys(validationErrors).length} error(s)</span>
                )}
              </div>
            </div>

            {/* Attachments */}
            {attachments.length > 0 && (
              <div className="p-3 border-b border-gray-200 bg-blue-50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-gray-700">
                    Attachments ({attachments.length}) - {getTotalAttachmentSize()} MB
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {attachments.map((file, index) => (
                    <div key={index} className="flex items-center justify-between space-x-2 bg-white px-3 py-2 rounded border">
                      <div className="flex items-center space-x-2 flex-1 min-w-0">
                        <Paperclip className="h-4 w-4 text-gray-400 flex-shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm text-gray-700 truncate">{file.name}</div>
                          <div className="text-xs text-gray-500">
                            {(file.size / 1024).toFixed(1)} KB
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => removeAttachment(index)}
                        className="text-gray-400 hover:text-red-600 flex-shrink-0"
                        title="Remove attachment"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Message Body */}
            <div className="flex-1 p-4">
              {showPreview ? (
                <div className="w-full h-full min-h-[200px] border border-gray-300 rounded-md p-3 bg-gray-50">
                  <h3 className="text-sm font-medium text-gray-700 mb-2">Preview:</h3>
                  <div 
                    className="prose prose-sm max-w-none"
                    dangerouslySetInnerHTML={{ __html: formData.body || '<p class="text-gray-500">No content</p>' }}
                  />
                </div>
              ) : isRichEditor ? (
                <div
                  ref={editorRef}
                  contentEditable
                  onInput={handleBodyChange}
                  onKeyDown={handleKeyDown}
                  className="w-full h-full min-h-[200px] outline-none border border-gray-300 rounded-md p-3 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  style={{ whiteSpace: 'pre-wrap' }}
                  suppressContentEditableWarning={true}
                  data-placeholder="Type your message..."
                />
              ) : (
                <textarea
                  ref={textareaRef}
                  value={formData.body}
                  onChange={handleTextareaChange}
                  onKeyDown={handleKeyDown}
                  className="w-full h-full min-h-[200px] outline-none border border-gray-300 rounded-md p-3 text-sm resize-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="Type your message..."
                />
              )}
            </div>

            {/* Enhanced Footer */}
            <div className="flex items-center justify-between p-4 border-t border-gray-200 bg-gray-50">
              <div className="flex items-center space-x-4">
                <div className="text-xs text-gray-500">
                  Ctrl+Enter to send • Ctrl+S to save
                </div>
                <div className="flex items-center space-x-2 text-xs">
                  <span className="text-gray-500">Auto-save:</span>
                  {draft ? (
                    <span className="text-green-600 flex items-center">
                      <div className="w-2 h-2 bg-green-500 rounded-full mr-1"></div>
                      ON
                    </span>
                  ) : (
                    <span className="text-gray-400">OFF</span>
                  )}
                  {lastSaved && (
                    <span className="text-gray-500">
                      • Last saved: {lastSaved.toLocaleTimeString()}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={saveDraft}
                  disabled={isSavingDraft}
                  className="px-3 py-2 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-200 rounded-md disabled:opacity-50"
                >
                  {isSavingDraft ? 'Saving...' : 'Save Draft'}
                </button>
                <button
                  onClick={onClose}
                  className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-200 rounded-md"
                  disabled={isSending}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSend}
                  disabled={isSending || !formData.to.trim() || Object.keys(validationErrors).length > 0}
                  className="px-8 py-3 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-3 transition-colors min-w-[140px]"
                >
                  {isSending ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      <span>Send{Object.keys(validationErrors).length > 0 ? ' (Fix errors)' : ''}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
