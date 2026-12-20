import { useState, useEffect, useCallback } from "react";
import { CreateBudgetData, Budget, EssentialItem } from "@/types";
import {
  getInitialBudgetFormData,
  calculateBudgetTotal,
} from "@/utils/form.utils";
import { validateBudgetItemData } from "@/helpers/budget.helpers";

interface UseBudgetFormOptions {
  editingBudget?: Budget | null;
  onSubmit: (data: CreateBudgetData) => void;
  open: boolean;
  defaultMonth?: string;
}

export function useBudgetForm({
  editingBudget,
  onSubmit,
  open,
  defaultMonth,
}: UseBudgetFormOptions) {
  const [formData, setFormData] = useState<CreateBudgetData>(
    getInitialBudgetFormData(editingBudget, defaultMonth)
  );
  const [newItemName, setNewItemName] = useState("");
  const [newItemAmount, setNewItemAmount] = useState("");
  const [newItemCategory, setNewItemCategory] = useState("");

  useEffect(() => {
    if (open) {
      const initialData = getInitialBudgetFormData(editingBudget, defaultMonth);
      setFormData(initialData);
      setNewItemName("");
      setNewItemAmount("");
      setNewItemCategory("");
    }
  }, [editingBudget, open, defaultMonth]);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();

      // Trim all essential item names before submission
      const trimmedData: CreateBudgetData = {
        ...formData,
        essentialItems: formData.essentialItems?.map((item) => ({
          ...item,
          name: item.name?.trim() || "",
        })),
      };

      onSubmit(trimmedData);
    },
    [formData, onSubmit]
  );

  const addEssentialItem = useCallback(() => {
    if (!newItemName.trim()) return;

    const item: EssentialItem = {
      name: newItemName.trim(),
      amount: newItemAmount ? parseFloat(newItemAmount) : undefined,
      category: newItemCategory || undefined,
    };

    const validation = validateBudgetItemData(item);
    if (!validation.valid) {
      // Could show error message here, but for now just prevent adding
      return;
    }

    setFormData((prev) => ({
      ...prev,
      essentialItems: [...(prev.essentialItems || []), item],
    }));

    setNewItemName("");
    setNewItemAmount("");
    setNewItemCategory("");
  }, [newItemName, newItemAmount, newItemCategory]);

  const updateItemCategory = (index: number, category: string) => {
    setFormData(prev => ({ ...prev, essentialItems: prev.essentialItems?.map((item, i) =>
      i === index ? { ...item, category: category || undefined } : item) }));
  };

  const removeEssentialItem = useCallback((index: number) => {
    setFormData((prev) => ({
      ...prev,
      essentialItems: prev.essentialItems?.filter((_, i) => i !== index) || [],
    }));
  }, []);

  const totalBudget = calculateBudgetTotal(formData.essentialItems || []);
  const hasUnaddedItems =
    newItemName.trim() !== "" || newItemAmount.trim() !== "" || newItemCategory !== "";
  const isSubmitDisabled = hasUnaddedItems;

  return {
    formData,
    newItemName,
    newItemAmount,
    newItemCategory,
    setNewItemCategory,
    updateItemCategory,
    totalBudget,
    isSubmitDisabled,
    setNewItemName,
    setNewItemAmount,
    handleSubmit,
    addEssentialItem,
    removeEssentialItem,
    setFormDataMonth: (month: string) => {
      setFormData((prev) => ({ ...prev, month }));
    },
  };
}
