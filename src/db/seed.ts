import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  settings,
  categories,
  manufacturers,
  suppliers,
  customers,
  medicines,
  medicineBatches,
  purchases,
  purchaseItems,
  supplierLedger,
  sales,
  saleItems,
  customerLedger,
  stockMovements,
  expenses,
  cashTransactions,
  activityLogs,
} from './schema.ts';
import { getTodayKarachi, computeEan13CheckDigit } from '../utils/pharmacy.ts';

function addDaysIso(baseIso: string, delta: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function ean(prefix12: string): string {
  return `${prefix12}${computeEan13CheckDigit(prefix12)}`;
}

let seedPromise: Promise<void> | null = null;

/**
 * Idempotently seeds Ahmad Medical Store sample data if the catalog is empty.
 * Called lazily on first authenticated API call (never on server boot).
 */
export async function ensureSeeded(adminUserId?: number, adminEmail = 'system'): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      // Ensure singleton settings row exists
      await db
        .insert(settings)
        .values({
          id: 1,
          storeName: 'Ahmad Medical Store',
          location: 'Nawagai, Bajaur, Pakistan',
          phone: '+92 345 9001234',
          email: 'info@ahmadmedical.pk',
          licenseNumber: 'KP-DTL-2024-0418',
          ntn: '4182930-5',
          currency: 'PKR',
          defaultTaxPercent: '0',
          expiryAlertDays: '180,90,60,30',
          receiptFooter: 'Thank you for visiting Ahmad Medical Store, Nawagai. Wish you a speedy recovery!',
          requireRxConfirmation: true,
          allowCreditSales: true,
        })
        .onConflictDoNothing();

      const catCount = await db.select({ cnt: sql<number>`count(*)::int` }).from(categories);
      if ((catCount[0]?.cnt ?? 0) > 0) return;

      const today = getTodayKarachi();

      await db.transaction(async (tx) => {
        // 1. Categories
        const catRows = await tx
          .insert(categories)
          .values([
            { name: 'Analgesics & Antipyretics', description: 'Pain relief and fever management medicines' },
            { name: 'Antibiotics', description: 'Broad and narrow spectrum antimicrobial agents' },
            { name: 'Gastrointestinal', description: 'Antacids, PPIs, and digestive medicines' },
            { name: 'Diabetes Care', description: 'Oral hypoglycemics and glycemic control' },
            { name: 'Cardiovascular', description: 'Hypertension and cholesterol management' },
            { name: 'Respiratory & Allergy', description: 'Cough syrups, antihistamines, and inhalers' },
            { name: 'Vitamins & Supplements', description: 'Multivitamins, calcium, and electrolytes' },
            { name: 'Surgical & First Aid', description: 'Dressings, antiseptics, and clinical supplies' },
          ])
          .returning();
        const catId = (name: string) => catRows.find((c) => c.name === name)!.id;

        // 2. Manufacturers
        const mfgRows = await tx
          .insert(manufacturers)
          .values([
            { name: 'GSK Pakistan', country: 'Pakistan', phone: '+92 21 32578100', website: 'pk.gsk.com' },
            { name: 'Getz Pharma', country: 'Pakistan', phone: '+92 21 35061811', website: 'getzpharma.com' },
            { name: 'Abbott Laboratories', country: 'Pakistan', phone: '+92 21 35060211', website: 'pk.abbott' },
            { name: 'The Searle Company', country: 'Pakistan', phone: '+92 21 35064801', website: 'searlecompany.com' },
            { name: 'Sami Pharmaceuticals', country: 'Pakistan', phone: '+92 21 35061631', website: 'samipharma.com.pk' },
            { name: 'Sanofi Aventis', country: 'Pakistan', phone: '+92 21 35060221', website: 'sanofi.com.pk' },
            { name: 'Martin Dow', country: 'Pakistan', phone: '+92 21 35063631', website: 'martindow.com' },
            { name: 'Hilton Pharma', country: 'Pakistan', phone: '+92 21 35064231', website: 'hiltonpharma.com' },
          ])
          .returning();
        const mfgId = (name: string) => mfgRows.find((m) => m.name === name)!.id;

        // 3. Suppliers / Pharmaceutical Companies
        const supRows = await tx
          .insert(suppliers)
          .values([
            {
              companyName: 'ABC Pharmaceuticals',
              distributorName: 'Bajaur Medical Distributors',
              contactPerson: 'Haji Rahimullah',
              phone: '+92 300 9123456',
              whatsapp: '+92 300 9123456',
              email: 'orders@abcpharma.pk',
              address: 'Main Bazaar, Nawagai, Bajaur',
              ntn: '3120498-2',
              openingBalance: '0',
              paymentTerms: 'Net 30 Days',
              notes: 'Primary supplier for Panadol, Augmentin, and Brufen',
            },
            {
              companyName: 'Peshawar Pharma Traders',
              distributorName: 'Khyber Healthcare Distribution',
              contactPerson: 'Kamran Khan',
              phone: '+92 333 9876543',
              whatsapp: '+92 333 9876543',
              email: 'sales@peshawarpharma.pk',
              address: 'Karkhano Industrial Estate, Peshawar',
              ntn: '2849102-7',
              openingBalance: '25000',
              paymentTerms: 'Net 15 Days',
              notes: 'Weekly Tuesday delivery route to Nawagai',
            },
            {
              companyName: 'Swat Valley Distributors',
              distributorName: 'Northern MedSupply',
              contactPerson: 'Tariq Mahmood',
              phone: '+92 345 5566778',
              whatsapp: '+92 345 5566778',
              email: 'billing@swatmed.pk',
              address: 'GT Road, Mingora, Swat',
              ntn: '5519203-1',
              openingBalance: '0',
              paymentTerms: 'Net 30 Days',
              notes: 'Getz, Sami, and Searle authorized distributor',
            },
            {
              companyName: 'Abbott Direct Supply',
              distributorName: 'Frontier Abbott Depot',
              contactPerson: 'Faisal Afridi',
              phone: '+92 321 4433221',
              whatsapp: '+92 321 4433221',
              email: 'depot@frontiermed.pk',
              address: 'University Road, Peshawar',
              ntn: '1984320-9',
              openingBalance: '0',
              paymentTerms: 'Net 45 Days',
              notes: 'Direct Brufen, Glucophage & Pedialyte shipments',
            },
          ])
          .returning();
        const supId = (name: string) => supRows.find((s) => s.companyName === name)!.id;

        // 4. Customers
        const custRows = await tx
          .insert(customers)
          .values([
            { fullName: 'Haji Anwar Khan', phone: '+92 345 1122334', address: 'Mohallah Khel, Nawagai', patientRef: 'PT-101', notes: 'Regular monthly diabetes & BP medicines' },
            { fullName: 'Muhammad Bilal', phone: '+92 301 5544332', address: 'Near Tehsil Chowk, Nawagai', patientRef: 'PT-102', notes: 'Approved credit limit Rs. 15,000' },
            { fullName: 'Saima Bibi', phone: '+92 332 7788990', address: 'Village Charmang, Bajaur', patientRef: 'PT-103', notes: 'Family account' },
            { fullName: 'Dr. Shahzad Clinic', phone: '+92 300 6655443', address: 'Hospital Road, Nawagai', patientRef: 'CL-001', notes: 'Wholesale clinic supplies' },
          ])
          .returning();

        // 5. Medicines
        const medRows = await tx
          .insert(medicines)
          .values([
            {
              code: 'MED-001',
              name: 'Panadol 500mg',
              genericName: 'Paracetamol',
              brandName: 'Panadol',
              categoryId: catId('Analgesics & Antipyretics'),
              manufacturerId: mfgId('GSK Pakistan'),
              strength: '500 mg',
              dosageForm: 'Tablet',
              packSize: '1x10 Strips',
              unitOfMeasurement: 'Box',
              sellingUnit: 'Strip',
              unitsPerPack: 10,
              wholesalePrice: '132',
              barcode: ean('896100100001'),
              minStockLevel: 25,
              rackLocation: 'A-1',
              prescriptionRequired: false,
              description: 'Relief of mild to moderate pain and fever.',
            },
            {
              code: 'MED-002',
              name: 'Augmentin 625mg',
              genericName: 'Amoxicillin + Clavulanic Acid',
              brandName: 'Augmentin',
              categoryId: catId('Antibiotics'),
              manufacturerId: mfgId('GSK Pakistan'),
              strength: '625 mg',
              dosageForm: 'Tablet',
              packSize: '1x6 Tablets',
              unitOfMeasurement: 'Box',
              sellingUnit: 'Box',
              unitsPerPack: 1,
              wholesalePrice: '485',
              barcode: ean('896100100002'),
              minStockLevel: 15,
              rackLocation: 'B-2',
              prescriptionRequired: true,
              description: 'Prescription broad-spectrum antibiotic. Verify valid Rx before dispensing.',
            },
            {
              code: 'MED-003',
              name: 'Brufen 400mg',
              genericName: 'Ibuprofen',
              brandName: 'Brufen',
              categoryId: catId('Analgesics & Antipyretics'),
              manufacturerId: mfgId('Abbott Laboratories'),
              strength: '400 mg',
              dosageForm: 'Tablet',
              packSize: '3x10 Strips',
              unitOfMeasurement: 'Box',
              sellingUnit: 'Strip',
              unitsPerPack: 3,
              wholesalePrice: '98',
              barcode: ean('896100100003'),
              minStockLevel: 20,
              rackLocation: 'A-2',
              prescriptionRequired: false,
              description: 'Anti-inflammatory analgesic tablets.',
            },
            {
              code: 'MED-004',
              name: 'Risek 20mg',
              genericName: 'Omeprazole',
              brandName: 'Risek',
              categoryId: catId('Gastrointestinal'),
              manufacturerId: mfgId('Getz Pharma'),
              strength: '20 mg',
              dosageForm: 'Capsule',
              packSize: '2x7 Capsules',
              unitOfMeasurement: 'Box',
              sellingUnit: 'Strip',
              unitsPerPack: 2,
              wholesalePrice: '195',
              barcode: ean('896100100004'),
              minStockLevel: 20,
              rackLocation: 'C-1',
              prescriptionRequired: true,
              description: 'Proton pump inhibitor for acid reflux and gastritis.',
            },
            {
              code: 'MED-005',
              name: 'Flagyl 400mg',
              genericName: 'Metronidazole',
              brandName: 'Flagyl',
              categoryId: catId('Antibiotics'),
              manufacturerId: mfgId('Sanofi Aventis'),
              strength: '400 mg',
              dosageForm: 'Tablet',
              packSize: '2x10 Strips',
              unitOfMeasurement: 'Box',
              sellingUnit: 'Strip',
              unitsPerPack: 2,
              wholesalePrice: '72',
              barcode: ean('896100100005'),
              minStockLevel: 15,
              rackLocation: 'B-3',
              prescriptionRequired: true,
              description: 'Antiprotozoal and antibacterial prescription tablet.',
            },
            {
              code: 'MED-006',
              name: 'Glucophage 500mg',
              genericName: 'Metformin HCl',
              brandName: 'Glucophage',
              categoryId: catId('Diabetes Care'),
              manufacturerId: mfgId('Martin Dow'),
              strength: '500 mg',
              dosageForm: 'Tablet',
              packSize: '5x10 Strips',
              unitOfMeasurement: 'Box',
              sellingUnit: 'Strip',
              unitsPerPack: 5,
              wholesalePrice: '58',
              barcode: ean('896100100006'),
              minStockLevel: 20,
              rackLocation: 'D-1',
              prescriptionRequired: true,
              description: 'First-line oral therapy for Type 2 diabetes.',
            },
            {
              code: 'MED-007',
              name: 'Calpol Syrup 120ml',
              genericName: 'Paracetamol Suspension',
              brandName: 'Calpol',
              categoryId: catId('Analgesics & Antipyretics'),
              manufacturerId: mfgId('GSK Pakistan'),
              strength: '120 mg/5ml',
              dosageForm: 'Syrup',
              packSize: '120 ml Bottle',
              unitOfMeasurement: 'Bottle',
              sellingUnit: 'Bottle',
              unitsPerPack: 1,
              wholesalePrice: '155',
              barcode: ean('896100100007'),
              minStockLevel: 12,
              rackLocation: 'S-1',
              prescriptionRequired: false,
              description: 'Pediatric fever and pain relief suspension.',
            },
            {
              code: 'MED-008',
              name: 'Lipiget 10mg',
              genericName: 'Atorvastatin',
              brandName: 'Lipiget',
              categoryId: catId('Cardiovascular'),
              manufacturerId: mfgId('Getz Pharma'),
              strength: '10 mg',
              dosageForm: 'Tablet',
              packSize: '1x10 Tablets',
              unitOfMeasurement: 'Box',
              sellingUnit: 'Box',
              unitsPerPack: 1,
              wholesalePrice: '285',
              barcode: ean('896100100008'),
              minStockLevel: 15,
              rackLocation: 'D-3',
              prescriptionRequired: true,
              description: 'Lipid-lowering statin tablet.',
            },
            {
              code: 'MED-009',
              name: 'Rigix 10mg',
              genericName: 'Cetirizine Dihydrochloride',
              brandName: 'Rigix',
              categoryId: catId('Respiratory & Allergy'),
              manufacturerId: mfgId('The Searle Company'),
              strength: '10 mg',
              dosageForm: 'Tablet',
              packSize: '1x10 Tablets',
              unitOfMeasurement: 'Strip',
              sellingUnit: 'Strip',
              unitsPerPack: 1,
              wholesalePrice: '115',
              barcode: ean('896100100009'),
              minStockLevel: 18,
              rackLocation: 'E-1',
              prescriptionRequired: false,
              description: 'Non-sedating antihistamine for allergies.',
            },
            {
              code: 'MED-010',
              name: 'Hydryllin Syrup 120ml',
              genericName: 'Aminophylline + Diphenhydramine',
              brandName: 'Hydryllin',
              categoryId: catId('Respiratory & Allergy'),
              manufacturerId: mfgId('The Searle Company'),
              strength: '120 ml',
              dosageForm: 'Syrup',
              packSize: '120 ml Bottle',
              unitOfMeasurement: 'Bottle',
              sellingUnit: 'Bottle',
              unitsPerPack: 1,
              wholesalePrice: '142',
              barcode: ean('896100100010'),
              minStockLevel: 12,
              rackLocation: 'S-2',
              prescriptionRequired: false,
              description: 'Expectorant cough syrup for productive cough.',
            },
            {
              code: 'MED-011',
              name: 'Cac-1000 Plus',
              genericName: 'Calcium + Vitamin C + D3',
              brandName: 'Cac-1000',
              categoryId: catId('Vitamins & Supplements'),
              manufacturerId: mfgId('GSK Pakistan'),
              strength: '1000 mg',
              dosageForm: 'Effervescent',
              packSize: '10 Tablets Tube',
              unitOfMeasurement: 'Tube',
              sellingUnit: 'Tube',
              unitsPerPack: 1,
              wholesalePrice: '275',
              barcode: ean('896100100011'),
              minStockLevel: 12,
              rackLocation: 'V-1',
              prescriptionRequired: false,
              description: 'Effervescent bone health & immunity supplement.',
            },
            {
              code: 'MED-012',
              name: 'Pyodine Solution 60ml',
              genericName: 'Povidone-Iodine',
              brandName: 'Pyodine',
              categoryId: catId('Surgical & First Aid'),
              manufacturerId: mfgId('Hilton Pharma'),
              strength: '10% w/v',
              dosageForm: 'Solution',
              packSize: '60 ml Bottle',
              unitOfMeasurement: 'Bottle',
              sellingUnit: 'Bottle',
              unitsPerPack: 1,
              wholesalePrice: '165',
              barcode: ean('896100100012'),
              minStockLevel: 10,
              rackLocation: 'F-1',
              prescriptionRequired: false,
              description: 'Topical antiseptic for wounds and minor cuts.',
            },
            {
              code: 'MED-013',
              name: 'Sami Amoxil 500mg',
              genericName: 'Amoxicillin Trihydrate',
              brandName: 'Amoxil',
              categoryId: catId('Antibiotics'),
              manufacturerId: mfgId('Sami Pharmaceuticals'),
              strength: '500 mg',
              dosageForm: 'Capsule',
              packSize: '2x10 Capsules',
              unitOfMeasurement: 'Box',
              sellingUnit: 'Strip',
              unitsPerPack: 2,
              wholesalePrice: '130',
              barcode: ean('896100100013'),
              minStockLevel: 15,
              rackLocation: 'B-4',
              prescriptionRequired: true,
              description: 'Antibiotic capsules — prescription required.',
            },
            {
              code: 'MED-014',
              name: 'Pedialyte ORS Sachet',
              genericName: 'Oral Rehydration Salts',
              brandName: 'Pedialyte',
              categoryId: catId('Vitamins & Supplements'),
              manufacturerId: mfgId('Abbott Laboratories'),
              strength: '20.5 g',
              dosageForm: 'Sachet',
              packSize: '1 Sachet',
              unitOfMeasurement: 'Sachet',
              sellingUnit: 'Sachet',
              unitsPerPack: 1,
              wholesalePrice: '28',
              barcode: ean('896100100014'),
              minStockLevel: 30,
              rackLocation: 'C-4',
              prescriptionRequired: false,
              description: 'Oral electrolyte replacement therapy.',
            },
          ])
          .returning();

        const medId = (code: string) => medRows.find((m) => m.code === code)!.id;

        // 6. Batches (including 1 expired, 2 near expiry, 2 low stock)
        const batchRows = await tx
          .insert(medicineBatches)
          .values([
            // Panadol has 1 expired batch (cannot sell) + 2 valid batches (FEFO picks earlier expiry first)
            { medicineId: medId('MED-001'), batchNumber: 'PAN-2401-EXP', mfgDate: addDaysIso(today, -750), expiryDate: addDaysIso(today, -20), purchasePrice: '105', retailPrice: '150', wholesalePrice: '132', quantityUnits: 12, initialUnits: 50, supplierId: supId('ABC Pharmaceuticals') },
            { medicineId: medId('MED-001'), batchNumber: 'PAN-2603', mfgDate: addDaysIso(today, -120), expiryDate: addDaysIso(today, 25), purchasePrice: '110', retailPrice: '150', wholesalePrice: '132', quantityUnits: 20, initialUnits: 60, supplierId: supId('ABC Pharmaceuticals') },
            { medicineId: medId('MED-001'), batchNumber: 'PAN-2610', mfgDate: addDaysIso(today, -30), expiryDate: addDaysIso(today, 540), purchasePrice: '112', retailPrice: '150', wholesalePrice: '132', quantityUnits: 100, initialUnits: 100, supplierId: supId('ABC Pharmaceuticals') },

            // Augmentin — good stock
            { medicineId: medId('MED-002'), batchNumber: 'AUG-2608', mfgDate: addDaysIso(today, -60), expiryDate: addDaysIso(today, 480), purchasePrice: '410', retailPrice: '530', wholesalePrice: '485', quantityUnits: 50, initialUnits: 50, supplierId: supId('ABC Pharmaceuticals') },

            // Brufen — near expiry (50 days) + fresh stock
            { medicineId: medId('MED-003'), batchNumber: 'BRF-2512', mfgDate: addDaysIso(today, -310), expiryDate: addDaysIso(today, 50), purchasePrice: '78', retailPrice: '115', wholesalePrice: '98', quantityUnits: 18, initialUnits: 40, supplierId: supId('ABC Pharmaceuticals') },
            { medicineId: medId('MED-003'), batchNumber: 'BRF-2609', mfgDate: addDaysIso(today, -45), expiryDate: addDaysIso(today, 620), purchasePrice: '82', retailPrice: '115', wholesalePrice: '98', quantityUnits: 62, initialUnits: 80, supplierId: supId('Abbott Direct Supply') },

            // Risek
            { medicineId: medId('MED-004'), batchNumber: 'RSK-2605', mfgDate: addDaysIso(today, -90), expiryDate: addDaysIso(today, 420), purchasePrice: '165', retailPrice: '230', wholesalePrice: '195', quantityUnits: 45, initialUnits: 60, supplierId: supId('Swat Valley Distributors') },

            // Flagyl — LOW STOCK (only 8 strips left vs min 15)
            { medicineId: medId('MED-005'), batchNumber: 'FLG-2602', mfgDate: addDaysIso(today, -150), expiryDate: addDaysIso(today, 300), purchasePrice: '55', retailPrice: '85', wholesalePrice: '72', quantityUnits: 8, initialUnits: 50, supplierId: supId('Peshawar Pharma Traders') },

            // Glucophage
            { medicineId: medId('MED-006'), batchNumber: 'GLU-2607', mfgDate: addDaysIso(today, -80), expiryDate: addDaysIso(today, 520), purchasePrice: '46', retailPrice: '70', wholesalePrice: '58', quantityUnits: 90, initialUnits: 100, supplierId: supId('Abbott Direct Supply') },

            // Calpol — expiring in 75 days
            { medicineId: medId('MED-007'), batchNumber: 'CLP-2510', mfgDate: addDaysIso(today, -280), expiryDate: addDaysIso(today, 75), purchasePrice: '132', retailPrice: '185', wholesalePrice: '155', quantityUnits: 24, initialUnits: 36, supplierId: supId('Peshawar Pharma Traders') },

            // Lipiget
            { medicineId: medId('MED-008'), batchNumber: 'LPG-2606', mfgDate: addDaysIso(today, -95), expiryDate: addDaysIso(today, 450), purchasePrice: '240', retailPrice: '330', wholesalePrice: '285', quantityUnits: 32, initialUnits: 40, supplierId: supId('Swat Valley Distributors') },

            // Rigix — LOW STOCK (6 left vs min 18)
            { medicineId: medId('MED-009'), batchNumber: 'RGX-2604', mfgDate: addDaysIso(today, -120), expiryDate: addDaysIso(today, 360), purchasePrice: '92', retailPrice: '135', wholesalePrice: '115', quantityUnits: 6, initialUnits: 40, supplierId: supId('Swat Valley Distributors') },

            // Hydryllin — expiring in 140 days
            { medicineId: medId('MED-010'), batchNumber: 'HYD-2601', mfgDate: addDaysIso(today, -180), expiryDate: addDaysIso(today, 140), purchasePrice: '118', retailPrice: '170', wholesalePrice: '142', quantityUnits: 28, initialUnits: 40, supplierId: supId('Swat Valley Distributors') },

            // Cac-1000
            { medicineId: medId('MED-011'), batchNumber: 'CAC-2608', mfgDate: addDaysIso(today, -40), expiryDate: addDaysIso(today, 490), purchasePrice: '235', retailPrice: '320', wholesalePrice: '275', quantityUnits: 22, initialUnits: 30, supplierId: supId('Peshawar Pharma Traders') },

            // Pyodine
            { medicineId: medId('MED-012'), batchNumber: 'PYO-2603', mfgDate: addDaysIso(today, -100), expiryDate: addDaysIso(today, 700), purchasePrice: '140', retailPrice: '200', wholesalePrice: '165', quantityUnits: 18, initialUnits: 24, supplierId: supId('Peshawar Pharma Traders') },

            // Amoxil
            { medicineId: medId('MED-013'), batchNumber: 'AMX-2609', mfgDate: addDaysIso(today, -35), expiryDate: addDaysIso(today, 550), purchasePrice: '108', retailPrice: '160', wholesalePrice: '130', quantityUnits: 38, initialUnits: 50, supplierId: supId('Swat Valley Distributors') },

            // Pedialyte
            { medicineId: medId('MED-014'), batchNumber: 'PED-2610', mfgDate: addDaysIso(today, -20), expiryDate: addDaysIso(today, 410), purchasePrice: '22', retailPrice: '35', wholesalePrice: '28', quantityUnits: 85, initialUnits: 100, supplierId: supId('Abbott Direct Supply') },
          ])
          .returning();

        const findBatch = (bn: string) => batchRows.find((b) => b.batchNumber === bn)!;

        // 7. Purchases & Supplier Ledger (matching exact prompt scenario for ABC Pharmaceuticals!)
        const p1 = (
          await tx
            .insert(purchases)
            .values({
              invoiceNumber: 'PUR-2026-0001',
              supplierInvoiceNumber: 'ABC-88412',
              supplierId: supId('ABC Pharmaceuticals'),
              purchaseDate: addDaysIso(today, -5),
              subtotal: '150000',
              discountAmount: '0',
              taxAmount: '0',
              totalAmount: '150000',
              paidAmount: '50000',
              paymentMethod: 'Bank Transfer',
              status: 'confirmed',
              notes: 'Panadol, Augmentin, and Brufen stock arrival',
              createdByUserId: adminUserId ?? null,
            })
            .returning()
        )[0];

        await tx.insert(purchaseItems).values([
          {
            purchaseId: p1.id,
            medicineId: medId('MED-001'),
            batchId: findBatch('PAN-2610').id,
            batchNumber: 'PAN-2610',
            mfgDate: addDaysIso(today, -30),
            expiryDate: addDaysIso(today, 540),
            quantityPacks: 10,
            unitsAdded: 100,
            purchasePrice: '1120',
            retailPrice: '150',
            discountAmount: '0',
            taxAmount: '0',
            lineTotal: '11200',
          },
          {
            purchaseId: p1.id,
            medicineId: medId('MED-002'),
            batchId: findBatch('AUG-2608').id,
            batchNumber: 'AUG-2608',
            mfgDate: addDaysIso(today, -60),
            expiryDate: addDaysIso(today, 480),
            quantityPacks: 50,
            unitsAdded: 50,
            purchasePrice: '2640',
            retailPrice: '530',
            discountAmount: '0',
            taxAmount: '0',
            lineTotal: '132000',
          },
          {
            purchaseId: p1.id,
            medicineId: medId('MED-003'),
            batchId: findBatch('BRF-2512').id,
            batchNumber: 'BRF-2512',
            mfgDate: addDaysIso(today, -310),
            expiryDate: addDaysIso(today, 50),
            quantityPacks: 20,
            unitsAdded: 40,
            purchasePrice: '340',
            retailPrice: '115',
            discountAmount: '0',
            taxAmount: '0',
            lineTotal: '6800',
          },
        ]);

        const p2 = (
          await tx
            .insert(purchases)
            .values({
              invoiceNumber: 'PUR-2026-0002',
              supplierInvoiceNumber: 'SWAT-33201',
              supplierId: supId('Swat Valley Distributors'),
              purchaseDate: addDaysIso(today, -2),
              subtotal: '46500',
              discountAmount: '1500',
              taxAmount: '0',
              totalAmount: '45000',
              paidAmount: '25000',
              paymentMethod: 'Cash',
              status: 'confirmed',
              notes: 'Getz & Searle weekly supply',
              createdByUserId: adminUserId ?? null,
            })
            .returning()
        )[0];

        await tx.insert(purchaseItems).values([
          {
            purchaseId: p2.id,
            medicineId: medId('MED-004'),
            batchId: findBatch('RSK-2605').id,
            batchNumber: 'RSK-2605',
            mfgDate: addDaysIso(today, -90),
            expiryDate: addDaysIso(today, 420),
            quantityPacks: 30,
            unitsAdded: 60,
            purchasePrice: '1000',
            retailPrice: '230',
            discountAmount: '1000',
            taxAmount: '0',
            lineTotal: '29000',
          },
          {
            purchaseId: p2.id,
            medicineId: medId('MED-008'),
            batchId: findBatch('LPG-2606').id,
            batchNumber: 'LPG-2606',
            mfgDate: addDaysIso(today, -95),
            expiryDate: addDaysIso(today, 450),
            quantityPacks: 40,
            unitsAdded: 40,
            purchasePrice: '412.5',
            retailPrice: '330',
            discountAmount: '500',
            taxAmount: '0',
            lineTotal: '16000',
          },
        ]);

        // Immutable Supplier Ledger Entries
        // ABC Pharmaceuticals: 150,000 purchase - 50,000 initial payment - 30,000 follow-up = 70,000 outstanding
        await tx.insert(supplierLedger).values([
          {
            supplierId: supId('Peshawar Pharma Traders'),
            entryDate: addDaysIso(today, -15),
            entryType: 'opening_balance',
            referenceType: 'opening',
            referenceNumber: 'OPEN-2026-001',
            description: 'Opening payable balance brought forward',
            debit: '0',
            credit: '25000',
            createdByUserId: adminUserId ?? null,
          },
          {
            supplierId: supId('ABC Pharmaceuticals'),
            entryDate: addDaysIso(today, -5),
            entryType: 'purchase',
            referenceType: 'purchase',
            referenceId: p1.id,
            referenceNumber: p1.invoiceNumber,
            description: 'Medicine purchase invoice ABC-88412',
            debit: '0',
            credit: '150000',
            paymentMethod: 'Bank Transfer',
            createdByUserId: adminUserId ?? null,
          },
          {
            supplierId: supId('ABC Pharmaceuticals'),
            entryDate: addDaysIso(today, -5),
            entryType: 'payment',
            referenceType: 'purchase_payment',
            referenceId: p1.id,
            referenceNumber: 'PAY-2026-0001',
            description: 'Initial payment against PUR-2026-0001',
            debit: '50000',
            credit: '0',
            paymentMethod: 'Bank Transfer',
            createdByUserId: adminUserId ?? null,
          },
          {
            supplierId: supId('ABC Pharmaceuticals'),
            entryDate: addDaysIso(today, -1),
            entryType: 'payment',
            referenceType: 'supplier_payment',
            referenceNumber: 'PAY-2026-0002',
            description: 'Follow-up installment payment to Haji Rahimullah',
            debit: '30000',
            credit: '0',
            paymentMethod: 'Cash',
            createdByUserId: adminUserId ?? null,
          },
          {
            supplierId: supId('Swat Valley Distributors'),
            entryDate: addDaysIso(today, -2),
            entryType: 'purchase',
            referenceType: 'purchase',
            referenceId: p2.id,
            referenceNumber: p2.invoiceNumber,
            description: 'Medicine purchase invoice SWAT-33201',
            debit: '0',
            credit: '45000',
            paymentMethod: 'Cash',
            createdByUserId: adminUserId ?? null,
          },
          {
            supplierId: supId('Swat Valley Distributors'),
            entryDate: addDaysIso(today, -2),
            entryType: 'payment',
            referenceType: 'purchase_payment',
            referenceId: p2.id,
            referenceNumber: 'PAY-2026-0003',
            description: 'Partial cash payment against PUR-2026-0002',
            debit: '25000',
            credit: '0',
            paymentMethod: 'Cash',
            createdByUserId: adminUserId ?? null,
          },
        ]);

        // 8. Historical Sales spanning last 6 days + today
        const sampleSalesSpec = [
          {
            inv: 'INV-2026-0001',
            date: addDaysIso(today, -6),
            cust: custRows[0],
            method: 'Cash',
            items: [
              { code: 'MED-006', bn: 'GLU-2607', qty: 4, price: 70, cost: 46 },
              { code: 'MED-008', bn: 'LPG-2606', qty: 2, price: 330, cost: 240 },
            ],
            disc: 20,
            paid: 920,
          },
          {
            inv: 'INV-2026-0002',
            date: addDaysIso(today, -5),
            cust: null,
            method: 'Cash',
            items: [
              { code: 'MED-001', bn: 'PAN-2603', qty: 5, price: 150, cost: 110 },
              { code: 'MED-007', bn: 'CLP-2510', qty: 2, price: 185, cost: 132 },
            ],
            disc: 0,
            paid: 1120,
          },
          {
            inv: 'INV-2026-0003',
            date: addDaysIso(today, -4),
            cust: custRows[3],
            method: 'Bank Transfer',
            items: [
              { code: 'MED-002', bn: 'AUG-2608', qty: 4, price: 530, cost: 410 },
              { code: 'MED-004', bn: 'RSK-2605', qty: 6, price: 230, cost: 165 },
              { code: 'MED-012', bn: 'PYO-2603', qty: 3, price: 200, cost: 140 },
            ],
            disc: 100,
            paid: 4000,
          },
          {
            inv: 'INV-2026-0004',
            date: addDaysIso(today, -3),
            cust: custRows[1],
            method: 'Credit',
            items: [
              { code: 'MED-011', bn: 'CAC-2608', qty: 4, price: 320, cost: 235 },
              { code: 'MED-003', bn: 'BRF-2609', qty: 5, price: 115, cost: 82 },
              { code: 'MED-014', bn: 'PED-2610', qty: 10, price: 35, cost: 22 },
            ],
            disc: 0,
            paid: 1000, // Rs. 1,205 credit due
          },
          {
            inv: 'INV-2026-0005',
            date: addDaysIso(today, -2),
            cust: null,
            method: 'EasyPaisa',
            items: [
              { code: 'MED-010', bn: 'HYD-2601', qty: 4, price: 170, cost: 118 },
              { code: 'MED-009', bn: 'RGX-2604', qty: 4, price: 135, cost: 92 },
              { code: 'MED-013', bn: 'AMX-2609', qty: 3, price: 160, cost: 108 },
            ],
            disc: 0,
            paid: 1700,
          },
          {
            inv: 'INV-2026-0006',
            date: addDaysIso(today, -1),
            cust: custRows[2],
            method: 'Cash',
            items: [
              { code: 'MED-004', bn: 'RSK-2605', qty: 5, price: 230, cost: 165 },
              { code: 'MED-005', bn: 'FLG-2602', qty: 6, price: 85, cost: 55 },
              { code: 'MED-001', bn: 'PAN-2603', qty: 3, price: 150, cost: 110 },
            ],
            disc: 10,
            paid: 2100,
          },
          {
            inv: 'INV-2026-0007',
            date: today,
            cust: null,
            method: 'Cash',
            items: [
              { code: 'MED-001', bn: 'PAN-2603', qty: 2, price: 150, cost: 110 },
              { code: 'MED-002', bn: 'AUG-2608', qty: 1, price: 530, cost: 410 },
              { code: 'MED-007', bn: 'CLP-2510', qty: 1, price: 185, cost: 132 },
            ],
            disc: 0,
            paid: 1015,
          },
          {
            inv: 'INV-2026-0008',
            date: today,
            cust: custRows[0],
            method: 'JazzCash',
            items: [
              { code: 'MED-006', bn: 'GLU-2607', qty: 6, price: 70, cost: 46 },
              { code: 'MED-008', bn: 'LPG-2606', qty: 3, price: 330, cost: 240 },
              { code: 'MED-011', bn: 'CAC-2608', qty: 2, price: 320, cost: 235 },
            ],
            disc: 50,
            paid: 2000,
          },
        ];

        for (const spec of sampleSalesSpec) {
          const subtotal = spec.items.reduce((sum, i) => sum + i.qty * i.price, 0);
          const total = subtotal - spec.disc;
          const due = Math.max(0, total - spec.paid);
          const change = Math.max(0, spec.paid - total);

          const sRow = (
            await tx
              .insert(sales)
              .values({
                invoiceNumber: spec.inv,
                customerId: spec.cust?.id ?? null,
                customerName: spec.cust?.fullName ?? 'Walk-in Cash Customer',
                saleDate: spec.date,
                subtotal: String(subtotal),
                discountAmount: String(spec.disc),
                taxAmount: '0',
                totalAmount: String(total),
                paidAmount: String(Math.min(spec.paid, total)),
                changeReturned: String(change),
                dueAmount: String(due),
                paymentMethod: spec.method,
                status: 'completed',
                rxVerifiedBy: spec.items.some((i) => ['MED-002', 'MED-004', 'MED-005', 'MED-006', 'MED-008', 'MED-013'].includes(i.code))
                  ? 'Store Pharmacist'
                  : '',
                cashierName: 'Ahmad Store Staff',
                createdByUserId: adminUserId ?? null,
              })
              .returning()
          )[0];

          for (const it of spec.items) {
            const med = medRows.find((m) => m.code === it.code)!;
            const b = findBatch(it.bn);
            await tx.insert(saleItems).values({
              saleId: sRow.id,
              medicineId: med.id,
              batchId: b.id,
              medicineName: med.name,
              batchNumber: it.bn,
              quantityUnits: it.qty,
              unitCostPrice: String(it.cost),
              unitSalePrice: String(it.price),
              discountAmount: '0',
              lineTotal: String(it.qty * it.price),
            });
            await tx.insert(stockMovements).values({
              medicineId: med.id,
              batchId: b.id,
              movementType: 'sale',
              quantityChange: -it.qty,
              balanceAfter: b.quantityUnits,
              referenceNumber: spec.inv,
              reason: 'Counter POS Sale',
              createdByUserId: adminUserId ?? null,
            });
          }

          if (due > 0 && spec.cust) {
            await tx.insert(customerLedger).values({
              customerId: spec.cust.id,
              entryDate: spec.date,
              entryType: 'credit_sale',
              referenceNumber: spec.inv,
              description: `Credit balance on invoice ${spec.inv}`,
              debit: String(due),
              credit: '0',
              paymentMethod: 'Credit',
              createdByUserId: adminUserId ?? null,
            });
          }

          if (spec.paid > 0) {
            await tx.insert(cashTransactions).values({
              txnDate: spec.date,
              txnType: 'sale_in',
              direction: 'in',
              amount: String(Math.min(spec.paid, total)),
              paymentMethod: spec.method === 'Credit' ? 'Cash' : spec.method,
              description: `Sales receipt ${spec.inv}`,
              referenceNumber: spec.inv,
              createdByUserId: adminUserId ?? null,
            });
          }
        }

        // 9. Opening Cash & Expenses
        await tx.insert(cashTransactions).values([
          {
            txnDate: addDaysIso(today, -6),
            txnType: 'opening',
            direction: 'in',
            amount: '125000',
            paymentMethod: 'Cash',
            description: 'Opening cash register balance',
            referenceNumber: 'OPN-2026-001',
            createdByUserId: adminUserId ?? null,
          },
          {
            txnDate: addDaysIso(today, -5),
            txnType: 'supplier_payment_out',
            direction: 'out',
            amount: '50000',
            paymentMethod: 'Bank Transfer',
            description: 'Payment to ABC Pharmaceuticals (PUR-2026-0001)',
            referenceNumber: 'PAY-2026-0001',
            createdByUserId: adminUserId ?? null,
          },
          {
            txnDate: addDaysIso(today, -1),
            txnType: 'supplier_payment_out',
            direction: 'out',
            amount: '30000',
            paymentMethod: 'Cash',
            description: 'Installment payment to ABC Pharmaceuticals',
            referenceNumber: 'PAY-2026-0002',
            createdByUserId: adminUserId ?? null,
          },
          {
            txnDate: addDaysIso(today, -2),
            txnType: 'supplier_payment_out',
            direction: 'out',
            amount: '25000',
            paymentMethod: 'Cash',
            description: 'Partial payment to Swat Valley Distributors',
            referenceNumber: 'PAY-2026-0003',
            createdByUserId: adminUserId ?? null,
          },
        ]);

        const expRows = await tx
          .insert(expenses)
          .values([
            { expenseDate: addDaysIso(today, -4), category: 'rent', description: 'Shop rent — Main Bazaar Nawagai', amount: '25000', paymentMethod: 'Bank Transfer', referenceNumber: 'EXP-001', createdByUserId: adminUserId ?? null },
            { expenseDate: addDaysIso(today, -3), category: 'electricity', description: 'TESCO electricity bill & inverter backup', amount: '6800', paymentMethod: 'Cash', referenceNumber: 'EXP-002', createdByUserId: adminUserId ?? null },
            { expenseDate: addDaysIso(today, -1), category: 'transport', description: 'Peshawar to Nawagai medicine cargo freight', amount: '2400', paymentMethod: 'Cash', referenceNumber: 'EXP-003', createdByUserId: adminUserId ?? null },
            { expenseDate: today, category: 'other', description: 'Thermal receipt rolls & medicine bags', amount: '950', paymentMethod: 'Cash', referenceNumber: 'EXP-004', createdByUserId: adminUserId ?? null },
          ])
          .returning();

        for (const e of expRows) {
          await tx.insert(cashTransactions).values({
            txnDate: e.expenseDate,
            txnType: 'expense_out',
            direction: 'out',
            amount: e.amount,
            paymentMethod: e.paymentMethod,
            description: `Expense: ${e.description}`,
            referenceNumber: e.referenceNumber ?? '',
            createdByUserId: adminUserId ?? null,
          });
        }

        // 10. Stock movement logs for initial purchases
        await tx.insert(stockMovements).values([
          {
            medicineId: medId('MED-001'),
            batchId: findBatch('PAN-2610').id,
            movementType: 'purchase',
            quantityChange: 100,
            balanceAfter: 100,
            referenceNumber: 'PUR-2026-0001',
            reason: 'Received from ABC Pharmaceuticals',
            createdByUserId: adminUserId ?? null,
          },
          {
            medicineId: medId('MED-002'),
            batchId: findBatch('AUG-2608').id,
            movementType: 'purchase',
            quantityChange: 50,
            balanceAfter: 50,
            referenceNumber: 'PUR-2026-0001',
            reason: 'Received from ABC Pharmaceuticals',
            createdByUserId: adminUserId ?? null,
          },
        ]);

        // 11. Activity Audit Log
        await tx.insert(activityLogs).values([
          {
            userId: adminUserId ?? null,
            userEmail: adminEmail,
            action: 'seed_initialized',
            entityType: 'system',
            entityId: '1',
            details: 'Initialized Ahmad Medical Store Nawagai catalog, suppliers, ledgers, and opening balances.',
          },
        ]);
      });
    } catch (error) {
      seedPromise = null;
      console.error('Database seed error:', error);
    }
  })();

  return seedPromise;
}
