import { Module } from '@nestjs/common'
import { ExamsModule } from '../exams/exams.module'
import { PetsModule } from '../pets/pets.module'
import { StudyModule } from '../study/study.module'
import { AssignmentsController } from './assignments.controller'
import { AssignmentsService } from './assignments.service'

@Module({
  imports: [ExamsModule, PetsModule, StudyModule],
  controllers: [AssignmentsController],
  providers: [AssignmentsService],
})
export class AssignmentsModule {}
