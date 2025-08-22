import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // Create admin user
  const adminPassword = await bcrypt.hash('admin123', 12);
  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@supersplax.com' },
    update: {},
    create: {
      email: 'admin@supersplax.com',
      username: 'admin',
      password: adminPassword,
      firstName: 'Admin',
      lastName: 'User',
      role: 'ADMIN',
      isActive: true,
      emailVerified: true,
      emailVerifiedAt: new Date(),
    },
  });

  console.log('✅ Admin user created:', adminUser.email);

  // Create sample users
  for (let i = 1; i <= 5; i++) {
    const userPassword = await bcrypt.hash('user123', 12);
    const user = await prisma.user.upsert({
      where: { email: `user${i}@supersplax.com` },
      update: {},
      create: {
        email: `user${i}@supersplax.com`,
        username: `user${i}`,
        password: userPassword,
        firstName: `User`,
        lastName: `${i}`,
        role: 'USER',
        isActive: true,
        emailVerified: true,
        emailVerifiedAt: new Date(),
      },
    });
    console.log('✅ Sample user created:', user.email);
  }

  // Create default folders for admin
  const defaultFolders = [
    { name: 'Inbox', color: '#3B82F6', isSystem: true },
    { name: 'Sent', color: '#10B981', isSystem: true },
    { name: 'Drafts', color: '#F59E0B', isSystem: true },
    { name: 'Trash', color: '#EF4444', isSystem: true },
    { name: 'Archive', color: '#6B7280', isSystem: true },
    { name: 'Important', color: '#F59E0B', isSystem: false },
    { name: 'Work', color: '#8B5CF6', isSystem: false },
    { name: 'Personal', color: '#EC4899', isSystem: false },
  ];

  for (const folder of defaultFolders) {
    await prisma.folder.upsert({
      where: { 
        userId_name: {
          userId: adminUser.id,
          name: folder.name
        }
      },
      update: {},
      create: {
        name: folder.name,
        color: folder.color,
        isSystem: folder.isSystem,
        userId: adminUser.id,
      },
    });
  }

  console.log('✅ Default folders created');

  // Create sample labels
  const labels = [
    { name: 'Important', color: '#EF4444' },
    { name: 'Work', color: '#3B82F6' },
    { name: 'Personal', color: '#10B981' },
    { name: 'Follow-up', color: '#F59E0B' },
    { name: 'Urgent', color: '#DC2626' },
  ];

  for (const label of labels) {
    await prisma.label.upsert({
      where: {
        userId_name: {
          userId: adminUser.id,
          name: label.name
        }
      },
      update: {},
      create: {
        name: label.name,
        color: label.color,
        userId: adminUser.id,
      },
    });
  }

  console.log('✅ Sample labels created');

  console.log('🎉 Database seeding completed!');
  console.log('');
  console.log('📧 Login credentials:');
  console.log('  Admin: admin@supersplax.com / admin123');
  console.log('  Users: user1@supersplax.com / user123 (user1-user5)');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
