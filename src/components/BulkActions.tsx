'use client';

import { useState } from 'react';
import { 
  Archive, 
  Trash2, 
  Star, 
  Flag, 
  FolderOpen, 
  Tag, 
  Shield, 
  RotateCcw,
  Check,
  ChevronDown,
  X
} from 'lucide-react';
import { emailAPI, folderAPI, Folder } from '@/lib/api';
import { toast } from 'react-hot-toast';

interface BulkActionsProps {
  selectedEmails: string[];
  onAction: (action: string, emailIds: string[]) => void;
  onClear: () => void;
  folders: Folder[];
}

export default function BulkActions({ selectedEmails, onAction, onClear, folders }: BulkActionsProps) {
  const [showMoveMenu, setShowMoveMenu] = useState(false);
  const [showLabelMenu, setShowLabelMenu] = useState(false);
  const [loading, setLoading] = useState(false);

  if (selectedEmails.length === 0) return null;

  const handleAction = async (actionType: string, ...args: any[]) => {
    try {
      setLoading(true);
      
      switch (actionType) {
        case 'mark-read':
          await emailAPI.markAsRead(selectedEmails, true);
          toast.success(`${selectedEmails.length} emails marked as read`);
          break;
          
        case 'mark-unread':
          await emailAPI.markAsRead(selectedEmails, false);
          toast.success(`${selectedEmails.length} emails marked as unread`);
          break;
          
        case 'star':
          await emailAPI.toggleStar(selectedEmails, true);
          toast.success(`${selectedEmails.length} emails starred`);
          break;
          
        case 'unstar':
          await emailAPI.toggleStar(selectedEmails, false);
          toast.success(`${selectedEmails.length} emails unstarred`);
          break;
          
        case 'important':
          await emailAPI.toggleImportant(selectedEmails, true);
          toast.success(`${selectedEmails.length} emails marked as important`);
          break;
          
        case 'not-important':
          await emailAPI.toggleImportant(selectedEmails, false);
          toast.success(`${selectedEmails.length} emails marked as not important`);
          break;
          
        case 'archive':
          await emailAPI.archiveEmails(selectedEmails);
          toast.success(`${selectedEmails.length} emails archived`);
          break;
          
        case 'delete':
          await emailAPI.bulkDelete(selectedEmails);
          toast.success(`${selectedEmails.length} emails moved to trash`);
          break;
          
        case 'permanent-delete':
          if (window.confirm(`Permanently delete ${selectedEmails.length} emails? This cannot be undone.`)) {
            await emailAPI.bulkPermanentDelete(selectedEmails);
            toast.success(`${selectedEmails.length} emails permanently deleted`);
          } else {
            return;
          }
          break;
          
        case 'restore':
          await emailAPI.undeleteEmails(selectedEmails);
          toast.success(`${selectedEmails.length} emails restored`);
          break;
          
        case 'spam':
          await emailAPI.reportSpam(selectedEmails);
          toast.success(`${selectedEmails.length} emails reported as spam`);
          break;
          
        case 'not-spam':
          await emailAPI.markNotSpam(selectedEmails);
          toast.success(`${selectedEmails.length} emails marked as not spam`);
          break;
          
        case 'move-folder':
          const folderId = args[0];
          await emailAPI.moveToFolder(selectedEmails, folderId);
          const folder = folders.find(f => f.id === folderId);
          toast.success(`${selectedEmails.length} emails moved to ${folder?.name || 'folder'}`);
          setShowMoveMenu(false);
          break;
          
        default:
          console.warn('Unknown action:', actionType);
          return;
      }
      
      onAction(actionType, selectedEmails);
      onClear();
    } catch (error) {
      toast.error(`Failed to ${actionType.replace('-', ' ')} emails`);
      console.error('Bulk action error:', error);
    } finally {
      setLoading(false);
    }
  };

  const quickActions = [
    {
      icon: Check,
      label: 'Mark as Read',
      action: () => handleAction('mark-read'),
      color: 'text-green-600 hover:bg-green-50'
    },
    {
      icon: Star,
      label: 'Add Star',
      action: () => handleAction('star'),
      color: 'text-yellow-600 hover:bg-yellow-50'
    },
    {
      icon: Flag,
      label: 'Mark Important',
      action: () => handleAction('important'),
      color: 'text-red-600 hover:bg-red-50'
    },
    {
      icon: Archive,
      label: 'Archive',
      action: () => handleAction('archive'),
      color: 'text-blue-600 hover:bg-blue-50'
    },
    {
      icon: Trash2,
      label: 'Delete',
      action: () => handleAction('delete'),
      color: 'text-red-600 hover:bg-red-50'
    }
  ];

  return (
    <div className="bg-blue-50 border-b border-blue-200 px-4 py-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <Check className="w-4 h-4 text-blue-600" />
            <span className="text-sm font-medium text-blue-900">
              {selectedEmails.length} email{selectedEmails.length > 1 ? 's' : ''} selected
            </span>
          </div>
          
          <button
            onClick={onClear}
            className="text-blue-600 hover:text-blue-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center space-x-2">
          {/* Quick Actions */}
          {quickActions.map((action, index) => (
            <button
              key={index}
              onClick={action.action}
              disabled={loading}
              className={`p-2 rounded-lg transition-colors ${action.color} disabled:opacity-50`}
              title={action.label}
            >
              <action.icon className="w-4 h-4" />
            </button>
          ))}

          {/* Move to Folder */}
          <div className="relative">
            <button
              onClick={() => setShowMoveMenu(!showMoveMenu)}
              className="flex items-center space-x-1 p-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
              title="Move to folder"
            >
              <FolderOpen className="w-4 h-4" />
              <ChevronDown className="w-3 h-3" />
            </button>
            
            {showMoveMenu && (
              <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-200 rounded-lg shadow-lg z-20">
                <div className="py-1">
                  {folders.map((folder) => (
                    <button
                      key={folder.id}
                      onClick={() => handleAction('move-folder', folder.id)}
                      className="w-full px-4 py-2 text-left hover:bg-gray-50 flex items-center space-x-2"
                    >
                      <div 
                        className="w-3 h-3 rounded"
                        style={{ backgroundColor: folder.color || '#6B7280' }}
                      />
                      <span className="text-sm">{folder.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* More Actions Menu */}
          <div className="border-l border-blue-300 pl-2 ml-2">
            <select
              onChange={(e) => {
                if (e.target.value) {
                  handleAction(e.target.value);
                  e.target.value = '';
                }
              }}
              className="text-sm border-0 bg-transparent text-blue-900 focus:ring-0"
              disabled={loading}
            >
              <option value="">More actions...</option>
              <optgroup label="Mark as">
                <option value="mark-unread">Mark as unread</option>
                <option value="unstar">Remove star</option>
                <option value="not-important">Mark as not important</option>
              </optgroup>
              <optgroup label="Organize">
                <option value="restore">Restore from trash</option>
              </optgroup>
              <optgroup label="Security">
                <option value="spam">Report spam</option>
                <option value="not-spam">Not spam</option>
              </optgroup>
              <optgroup label="Delete">
                <option value="permanent-delete">Delete permanently</option>
              </optgroup>
            </select>
          </div>
        </div>
      </div>

      {/* Action Confirmation Bar */}
      {loading && (
        <div className="mt-2 text-sm text-blue-700">
          Processing {selectedEmails.length} emails...
        </div>
      )}
    </div>
  );
}
