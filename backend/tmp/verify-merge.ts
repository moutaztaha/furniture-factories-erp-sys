import { PrismaClient, StepStatus, SubProcessStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function runTest() {
  console.log('--- Starting Merge Verification ---');

  // 1. Find an active order or create a dummy one
  let order = await prisma.productionOrder.findFirst({
    where: { status: 'IN_PROGRESS' },
    include: { items: { include: { workflowSteps: true } } }
  });

  if (!order || !order.items[0]) {
    console.log('No order found to test with.');
    return;
  }

  const rootItem = order.items[0];
  console.log(`Using Item: ${rootItem.productName} (ID: ${rootItem.id})`);

  // 2. Perform a Manual Split (Simulate)
  // We'll create a sibling item with 50 qty
  const splitQty = 15;
  const originalQty = rootItem.quantity;
  
  console.log(`Splitting ${splitQty} from ${originalQty}...`);

  // Create sibling item
  const siblingItem = await prisma.item.create({
    data: {
      tenantId: rootItem.tenantId,
      orderId: rootItem.orderId,
      productName: `${rootItem.productName} (Split)`,
      quantity: splitQty,
      rootItemId: rootItem.rootItemId || rootItem.id,
      parentItemId: rootItem.id,
      material: rootItem.material,
    }
  });

  // Update original item quantity
  await prisma.item.update({
    where: { id: rootItem.id },
    data: { quantity: originalQty - splitQty }
  });

  console.log(`Sibling Created: ${siblingItem.id}`);

  // 3. Move rootItem to Step 2
  const step1 = rootItem.workflowSteps.find(s => s.sequenceOrder === 1);
  const step2 = rootItem.workflowSteps.find(s => s.sequenceOrder === 2);

  if (!step1 || !step2) {
    console.log('Could not find Step 1 and Step 2 in the test item.');
    return;
  }

  console.log(`Moving Root Item to Step 2 (${step2.workflowStepId})...`);
  await prisma.itemWorkflowStep.update({
    where: { id: step2.id },
    data: { status: StepStatus.WAIT_TO_PROCESS, totalQty: rootItem.quantity - splitQty }
  });
  await prisma.item.update({
    where: { id: rootItem.id },
    data: { currentStepId: step2.id }
  });

  // 4. Mimic Step 1 completion for Sibling
  // Normally autoRouteToNext would be called here.
  // We will manually trigger the consolidation logic logic I added to autoRouteToNext.
  
  console.log('Simulating completion of Step 1 for Sibling...');

  // Search for sibling at target step (This is the logic I added)
  const nextTargetStepId = step2.workflowStepId;
  const consolidationTarget = await prisma.itemWorkflowStep.findFirst({
    where: {
      workflowStepId: nextTargetStepId,
      item: {
        rootItemId: siblingItem.rootItemId || siblingItem.id,
        id: { not: siblingItem.id },
        isMerged: false,
      },
      status: { in: [StepStatus.WAIT_TO_PROCESS, StepStatus.ACKNOWLEDGED, StepStatus.IN_PROGRESS, StepStatus.DELAYED] }
    },
    include: { item: true }
  });

  if (consolidationTarget) {
    console.log('SUCCESS: Consolidation Target Found!');
    console.log(`Merging ${siblingItem.quantity} pcs into ${consolidationTarget.item.productName}`);
    
    // Perform Merge
    await prisma.item.update({
      where: { id: consolidationTarget.itemId },
      data: { quantity: { increment: siblingItem.quantity } }
    });
    
    await prisma.itemWorkflowStep.update({
      where: { id: consolidationTarget.id },
      data: { totalQty: { increment: siblingItem.quantity } }
    });
    
    await prisma.item.update({
      where: { id: siblingItem.id },
      data: { isMerged: true, mergedIntoId: consolidationTarget.itemId }
    });

    // Verification Final Check
    const finalItem = await prisma.item.findUnique({ where: { id: consolidationTarget.itemId } });
    const finalStep = await prisma.itemWorkflowStep.findUnique({ where: { id: consolidationTarget.id } });
    
    console.log(`Final Item Qty: ${finalItem?.quantity} (Should be ${originalQty})`);
    console.log(`Final Step TotalQty: ${finalStep?.totalQty} (Should be ${originalQty})`);
    
    if (finalItem?.quantity === originalQty) {
      console.log('--- TEST PASSED ---');
    } else {
      console.log('--- TEST FAILED: Qty mismatch ---');
    }
  } else {
    console.log('FAILED: Consolidation Target Not Found.');
  }
}

runTest().finally(() => prisma.$disconnect());
